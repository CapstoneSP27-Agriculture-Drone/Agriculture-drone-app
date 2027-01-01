package com.droneapp.module.iam.service;

import com.droneapp.module.iam.dto.PublicRegistrationDtos;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.module.kyc.service.KycFieldMatcher;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ImageSniffer;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Handles public registration with inline CCCD KYC (no OTP required at registration;
 * OTP is used subsequently when signing in).
 */
@Service
public class PublicRegistrationService {
    private static final Logger log = LoggerFactory.getLogger(PublicRegistrationService.class);
    private static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;

    private final UserRepository users;
    private final ObjectStorage storage;
    private final SupabaseAdminAuthClient supabaseAdminAuth;
    private final GeminiKycService geminiKyc;
    private final AuditLogRepository auditLogs;
    private final Clock clock;

    @Autowired
    public PublicRegistrationService(UserRepository users,
                                     ObjectStorage storage,
                                     SupabaseAdminAuthClient supabaseAdminAuth,
                                     @Nullable GeminiKycService geminiKyc,
                                     @Nullable AuditLogRepository auditLogs,
                                     Clock clock) {
        this.users = users;
        this.storage = storage;
        this.supabaseAdminAuth = supabaseAdminAuth;
        this.geminiKyc = geminiKyc;
        this.auditLogs = auditLogs;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public KycAiDtos.OcrDocumentResult ocrCccdForRegistration(PublicRegistrationDtos.OcrCccdRequest request) {
        Role role = validateSignupRole(request.role());
        if (request.docType() != KycDocType.CCCD_FRONT && request.docType() != KycDocType.CCCD_BACK) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DOC_TYPE",
                    "Chỉ hỗ trợ đọc ảnh CCCD mặt trước hoặc mặt sau khi đăng ký.");
        }
        DecodedImage img = decodeBase64Image(request.base64(), "Ảnh CCCD không hợp lệ.");

        if (geminiKyc == null || !geminiKyc.isConfigured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "KYC_AI_NOT_CONFIGURED",
                    "Dịch vụ đọc CCCD tự động chưa được cấu hình. Bạn có thể tự nhập thông tin.");
        }

        KycAiDtos.OcrDocumentResult ocr = geminiKyc.extractDocumentData(img.bytes(), img.mime(), request.docType());
        if (request.docType() == KycDocType.CCCD_FRONT
                && ocr.isValidFormat()
                && ocr.documentNumber() != null
                && !ocr.documentNumber().isBlank()) {
            String normalizedId = normalizeIdNumber(ocr.documentNumber());
            boolean dup = users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                    normalizedId, role, UserService.LOCKED_ID_NUMBER_STATUSES);
            if (dup) {
                String dupMsg = UserService.duplicateCccdMessageForRole(role);
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "DUPLICATE_ID_NUMBER",
                        dupMsg,
                        Map.of("idNumber", dupMsg)
                );
            }
        }
        return ocr;
    }

    @Transactional
    public PublicRegistrationDtos.RegisterWithKycResponse registerWithKyc(
            PublicRegistrationDtos.RegisterWithKycRequest request) {
        Role role = validateSignupRole(request.role());
        String email = request.email().strip().toLowerCase(Locale.ROOT);
        String fullName = request.fullName().strip();
        String idNo = normalizeIdNumber(request.idNumber());

        // 1. Check duplicate email before any AI call or external user creation
        if (users.findByEmailIgnoreCaseAndDeletedAtIsNull(email).isPresent()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "EMAIL_ALREADY_EXISTS",
                    "Email này đã được đăng ký. Vui lòng chuyển sang mục Đăng nhập.",
                    Map.of("email", "Email này đã có tài khoản. Hãy chuyển sang Đăng nhập.")
            );
        }

        // 2. Check duplicate CCCD for same role (stage 2 guard)
        if (users.existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
                idNo, role, UserService.LOCKED_ID_NUMBER_STATUSES)) {
            String dupMsg = UserService.duplicateCccdMessageForRole(role);
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_ID_NUMBER",
                    dupMsg,
                    Map.of("idNumber", dupMsg)
            );
        }

        // 3. Validate 3 images
        DecodedImage frontImg = decodeBase64Image(request.idFrontBase64(), "Ảnh mặt trước CCCD không hợp lệ.");
        DecodedImage backImg = decodeBase64Image(request.idBackBase64(), "Ảnh mặt sau CCCD không hợp lệ.");
        DecodedImage selfieImg = decodeBase64Image(request.selfieBase64(), "Ảnh chân dung xác thực không hợp lệ.");

        Instant now = clock.instant();
        LocalDate extractedDob = null;
        boolean autoApproved = false;
        String reviewNote = null;
        int priorAttempts = request.faceAttemptCount() == null ? 0 : Math.max(0, request.faceAttemptCount());

        // 4. AI Verification BEFORE creating Supabase/DB account (avoids orphan accounts on typo/blurry selfie)
        // #19: Nếu AI lỗi tạm thời (5xx/429) -> fallback chuyển PENDING duyệt tay, không làm kẹt người dùng
        if (geminiKyc != null && geminiKyc.isConfigured()) {
            try {
                extractedDob = verifyFrontCccdFields(frontImg, fullName, idNo);

                var face = geminiKyc.compareFaces(frontImg.bytes(), frontImg.mime(), selfieImg.bytes(), selfieImg.mime());
                log.info("register.kyc face-check email={} role={} isMatch={} similarity={} bothIdCard={} priorAttempts={}",
                        email, role, face.isMatch(), face.similarity(), face.isBothImgIDCard(), priorAttempts);

                if (face.isMatch()
                        && !face.isBothImgIDCard()
                        && face.similarity() >= UserService.AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD) {
                    autoApproved = true;
                    reviewNote = String.format(Locale.US,
                            "Hệ thống tự động duyệt khi đăng ký (khớp khuôn mặt %.1f%%): %s",
                            face.similarity(),
                            face.reason() == null ? "Khuôn mặt trùng khớp CCCD." : face.reason().strip());
                } else {
                    int nextAttempts = priorAttempts + 1;
                    String failReason = face.isBothImgIDCard()
                            ? "Cả hai ảnh đều là ảnh thẻ CCCD, vui lòng chụp ảnh chân dung thật."
                            : (face.reason() == null || face.reason().isBlank()
                                    ? "Khuôn mặt trên ảnh chân dung chưa khớp với ảnh CCCD."
                                    : face.reason().strip());
                    if (nextAttempts < UserService.MAX_FACE_VERIFY_ATTEMPTS) {
                        int remaining = UserService.MAX_FACE_VERIFY_ATTEMPTS - nextAttempts;
                        throw new ApiException(
                                HttpStatus.UNPROCESSABLE_ENTITY,
                                "KYC_FACE_MISMATCH",
                                failReason,
                                Map.of(
                                        "selfieBase64", failReason,
                                        "remainingAttempts", String.valueOf(remaining)
                                )
                        );
                    }
                    // Exhausted 3 attempts -> create account with PENDING manual review
                    reviewNote = String.format(Locale.US,
                            "Chuyển duyệt thủ công sau %d lần đối chiếu khuôn mặt chưa khớp (%.1f%%): %s",
                            nextAttempts, face.similarity(), failReason);
                }
            } catch (ApiException ex) {
                if (ex.getStatus().is5xxServerError() || ex.getStatus() == HttpStatus.TOO_MANY_REQUESTS) {
                    log.warn("register.kyc ai-temporary-error fallback-pending email={} code={}", email, ex.getCode());
                    autoApproved = false;
                    reviewNote = "Hệ thống đọc CCCD AI tạm thời bận — chuyển Quản trị viên duyệt thủ công.";
                } else {
                    throw ex;
                }
            }
        }

        // 5. Create confirmed user in Supabase Auth (no OTP needed at signup)
        UUID userId = supabaseAdminAuth.createConfirmedEmailUser(email, role);

        // #20: Nếu bước lưu ảnh hoặc lưu DB lỗi -> tự động xóa user vừa tạo trên Supabase Auth để không để lại rác
        User user;
        try {
            // 6. Store the 3 private KYC images under kyc/{userId}/...
            String frontKey = StorageKeys.kycKey(userId, frontImg.mime());
            String backKey = StorageKeys.kycKey(userId, backImg.mime());
            String selfieKey = StorageKeys.kycKey(userId, selfieImg.mime());
            storage.put(ObjectStorage.Visibility.PRIVATE, frontKey, frontImg.bytes(), frontImg.mime());
            storage.put(ObjectStorage.Visibility.PRIVATE, backKey, backImg.bytes(), backImg.mime());
            storage.put(ObjectStorage.Visibility.PRIVATE, selfieKey, selfieImg.bytes(), selfieImg.mime());

            // 7. Persist User with fixed role and KYC status
            user = new User(userId, role, email, null, fullName, now);
            user.recordKycSubmissionDraft(fullName, idNo, frontKey, backKey, selfieKey, extractedDob, now);
            if (autoApproved) {
                user.approveKyc(null, reviewNote, now);
            } else {
                user.markPendingManualReview(reviewNote, now);
            }
            users.save(user);
        } catch (RuntimeException ex) {
            supabaseAdminAuth.deleteUserById(userId);
            throw ex;
        }

        if (auditLogs != null) {
            auditLogs.save(new AuditLog(
                    null,
                    ActorType.SYSTEM,
                    autoApproved ? "REGISTER_KYC_AUTO_APPROVED" : "REGISTER_KYC_PENDING_REVIEW",
                    "USER_KYC",
                    userId,
                    null,
                    String.format(Locale.US, "{\"role\":\"%s\",\"kycStatus\":\"%s\"}",
                            role.name(), user.getKycStatus().name()),
                    reviewNote,
                    null,
                    now
            ));
        }

        String msg = autoApproved
                ? "Đăng ký và xác thực CCCD thành công! Hãy đăng nhập bằng mã OTP gửi về email."
                : "Đăng ký thành công! Hồ sơ KYC đã được chuyển Quản trị viên duyệt. Bạn có thể đăng nhập bằng mã OTP ngay bây giờ.";

        return new PublicRegistrationDtos.RegisterWithKycResponse(
                userId,
                email,
                role,
                user.getKycStatus(),
                msg
        );
    }

    private LocalDate verifyFrontCccdFields(DecodedImage frontImg, String fullName, String idNo) {
        var ocr = geminiKyc.extractDocumentData(frontImg.bytes(), frontImg.mime(), KycDocType.CCCD_FRONT);
        if (ocr == null) {
            return null;
        }
        if (!ocr.isValidFormat()) {
            String reason = ocr.validationError() != null && !ocr.validationError().isBlank()
                    ? ocr.validationError().strip()
                    : "Ảnh mặt trước CCCD bị mờ, lóa hoặc không hợp lệ. Vui lòng chụp lại rõ nét.";
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "KYC_DOCUMENT_UNREADABLE",
                    reason,
                    Map.of("idFrontBase64", reason)
            );
        }

        var nameMatch = KycFieldMatcher.matchFullName(fullName, ocr.fullName());
        var idMatch = KycFieldMatcher.matchIdNumber(idNo, ocr.documentNumber());

        Map<String, String> unreadableErrors = new LinkedHashMap<>();
        if (nameMatch.level() == KycFieldMatcher.MatchLevel.UNREADABLE) {
            unreadableErrors.put("fullName", nameMatch.detail());
        }
        if (idMatch.level() == KycFieldMatcher.MatchLevel.UNREADABLE) {
            unreadableErrors.put("idNumber", idMatch.detail());
        }
        if (!unreadableErrors.isEmpty()) {
            unreadableErrors.putIfAbsent("idFrontBase64",
                    "Ảnh CCCD mặt trước chưa đủ rõ để đọc Họ tên và Số CCCD. Vui lòng chụp lại.");
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "KYC_DOCUMENT_UNREADABLE",
                    "Ảnh CCCD mặt trước bị mờ, không đọc được đầy đủ Họ tên hoặc Số CCCD. Vui lòng chụp lại rõ nét hơn.",
                    unreadableErrors
            );
        }

        Map<String, String> mismatchErrors = new LinkedHashMap<>();
        if (!nameMatch.isAccepted()) {
            mismatchErrors.put("fullName", nameMatch.detail());
        }
        if (!idMatch.isAccepted()) {
            mismatchErrors.put("idNumber", idMatch.detail());
        }
        if (!mismatchErrors.isEmpty()) {
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "KYC_FIELD_MISMATCH",
                    String.join(" ", mismatchErrors.values()),
                    mismatchErrors
            );
        }

        return KycFieldMatcher.parseIsoDateSafe(ocr.dateOfBirth());
    }

    private static Role validateSignupRole(Role role) {
        if (role != Role.FARMER && role != Role.PARTNER) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SIGNUP_ROLE",
                    "Chỉ được phép đăng ký vai trò Khách hàng (FARMER) hoặc Phi công (PARTNER).");
        }
        return role;
    }

    private static String normalizeIdNumber(String raw) {
        String digits = raw.replaceAll("\\D", "");
        return (digits.length() >= 9 && digits.length() <= 12) ? digits : raw.strip();
    }

    private record DecodedImage(byte[] bytes, String mime) { }

    private static DecodedImage decodeBase64Image(String rawBase64, String errorMessage) {
        if (rawBase64 == null || rawBase64.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", errorMessage);
        }
        String raw = rawBase64.strip();
        int comma = raw.indexOf(',');
        if (raw.startsWith("data:") && comma >= 0) {
            raw = raw.substring(comma + 1);
        }
        raw = raw.replaceAll("\\s+", "");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(raw);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BASE64", errorMessage);
        }
        if (bytes.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", errorMessage);
        }
        if (bytes.length > MAX_IMAGE_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE",
                    "Ảnh tải lên vượt quá dung lượng tối đa 10MB.");
        }
        String mime = ImageSniffer.detect(bytes);
        if (mime == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE",
                    "Chỉ chấp nhận ảnh định dạng JPEG, PNG, WebP hoặc HEIC.");
        }
        return new DecodedImage(bytes, mime);
    }
}
