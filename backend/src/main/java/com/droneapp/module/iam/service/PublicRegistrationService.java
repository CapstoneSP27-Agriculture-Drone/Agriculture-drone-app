package com.droneapp.module.iam.service;

import com.droneapp.module.iam.dto.PublicRegistrationDtos;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.RegistrationFaceCheck;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.FaceCheckStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.FaceVerificationService;
import com.droneapp.module.kyc.service.GeminiFaceVerificationService;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.module.kyc.service.KycFieldMatcher;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ImageSniffer;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.PhoneNumbers;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Phiên bản 0.2 (31/12/2026) · M_Đăng kí khách hàng v0.8, M_Đăng kí phi công v0.10.
 * Handles public registration with inline CCCD KYC (no OTP required at registration;
 * OTP is used subsequently when signing in). The face is compared by {@link #verifyFace}
 * as soon as the selfie is taken; {@link #registerWithKyc} only reads that stored result.
 */
@Service
public class PublicRegistrationService {
    private static final Logger log = LoggerFactory.getLogger(PublicRegistrationService.class);
    private static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;

    private final UserRepository users;
    private final ObjectStorage storage;
    private final SupabaseAdminAuthClient supabaseAdminAuth;
    private final RegistrationFaceCheckStore faceChecks;
    private final GeminiKycService geminiKyc;
    private final FaceVerificationService faceVerification;
    private final AuditLogRepository auditLogs;
    private final Clock clock;

    public PublicRegistrationService(UserRepository users,
                                     ObjectStorage storage,
                                     SupabaseAdminAuthClient supabaseAdminAuth,
                                     RegistrationFaceCheckStore faceChecks,
                                     @Nullable GeminiKycService geminiKyc,
                                     @Nullable AuditLogRepository auditLogs,
                                     Clock clock) {
        this(users, storage, supabaseAdminAuth, faceChecks, geminiKyc,
                geminiKyc != null ? new GeminiFaceVerificationService(geminiKyc) : null,
                auditLogs, clock);
    }

    @Autowired
    public PublicRegistrationService(UserRepository users,
                                     ObjectStorage storage,
                                     SupabaseAdminAuthClient supabaseAdminAuth,
                                     RegistrationFaceCheckStore faceChecks,
                                     @Nullable GeminiKycService geminiKyc,
                                     @Nullable FaceVerificationService faceVerification,
                                     @Nullable AuditLogRepository auditLogs,
                                     Clock clock) {
        this.users = users;
        this.storage = storage;
        this.supabaseAdminAuth = supabaseAdminAuth;
        this.faceChecks = faceChecks;
        this.geminiKyc = geminiKyc;
        this.faceVerification = faceVerification;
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

        if (!ocrConfigured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "KYC_AI_NOT_CONFIGURED",
                    "Dịch vụ đọc CCCD tự động chưa được cấu hình. Bạn có thể tự nhập thông tin.");
        }

        KycAiDtos.OcrDocumentResult ocr = geminiKyc.extractDocumentData(img.bytes(), img.mime(), request.docType());
        if (request.docType() == KycDocType.CCCD_FRONT
                && ocr.isValidFormat()
                && ocr.documentNumber() != null
                && !ocr.documentNumber().isBlank()) {
            ensureCccdNotUsed(normalizeIdNumber(ocr.documentNumber()), role);
        }
        return ocr;
    }

    /**
     * Compares the selfie with the CCCD photo right after it is taken. Not transactional on purpose:
     * the AI calls take seconds and must not hold a database connection.
     */
    public PublicRegistrationDtos.VerifyFaceResponse verifyFace(PublicRegistrationDtos.VerifyFaceRequest request) {
        Role role = validateSignupRole(request.role());
        String fullName = request.fullName().strip();
        String idNo = normalizeIdNumber(request.idNumber());
        ensureCccdNotUsed(idNo, role);
        DecodedImage frontImg = decodeBase64Image(request.idFrontBase64(), "Ảnh mặt trước CCCD không hợp lệ.");
        DecodedImage selfieImg = decodeBase64Image(request.selfieBase64(), "Ảnh chân dung xác thực không hợp lệ.");

        if (!faceConfigured()) {
            return faceResponse(FaceCheckStatus.MANUAL_REVIEW, 0);
        }

        String idHash = sha256(idNo.getBytes(StandardCharsets.UTF_8));
        String frontHash = sha256(frontImg.bytes());
        // Retaking only the selfie does not read the same CCCD photo again
        CccdFacts facts = faceChecks.find(role, idHash)
                .filter(c -> frontHash.equals(c.getFrontHash()))
                .map(c -> new CccdFacts(c.getOcrFullName(), c.getOcrDateOfBirth()))
                .orElse(null);
        if (facts == null) {
            facts = ocrConfigured() ? readFrontCccd(frontImg, fullName, idNo) : new CccdFacts(null, null);
        } else if (facts.fullName() != null && !facts.fullName().isBlank()) {
            ensureNameMatches(fullName, facts.fullName());
        }

        var photos = new RegistrationFaceCheckStore.Photos(
                frontHash, sha256(selfieImg.bytes()), facts.fullName(), facts.dateOfBirth());
        var settled = faceChecks.begin(role, idHash, photos);
        if (settled.isPresent()) {
            return faceResponse(settled.get(), 0);
        }

        KycAiDtos.FaceCompareResult face;
        try {
            face = faceVerification.compareFaces(frontImg.bytes(), frontImg.mime(), selfieImg.bytes(), selfieImg.mime());
        } catch (RuntimeException ex) {
            faceChecks.refund(role, idHash);
            throw ex;
        }
        double normalizedSimilarity = GeminiKycService.normalizeSimilarity(face.similarity());
        log.info("register.kyc face-check role={} isMatch={} rawSimilarity={} similarity={} bothIdCard={} threshold={} reason={}",
                role, face.isMatch(), face.similarity(), normalizedSimilarity,
                face.isBothImgIDCard(), UserService.AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD, face.reason());

        if (face.isMatch()
                && !face.isBothImgIDCard()
                && normalizedSimilarity >= UserService.AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD) {
            faceChecks.pass(role, idHash, photos, String.format(Locale.US,
                    "Hệ thống tự động duyệt khi đăng ký (khớp khuôn mặt %.1f%%): %s",
                    normalizedSimilarity,
                    face.reason() == null ? "Khuôn mặt trùng khớp CCCD." : face.reason().strip()));
            return faceResponse(FaceCheckStatus.PASSED, 0);
        }

        String failReason = face.isBothImgIDCard()
                ? "Cả hai ảnh đều là ảnh thẻ CCCD, vui lòng chụp ảnh chân dung thật."
                : (face.reason() == null || face.reason().isBlank()
                ? "Khuôn mặt trên ảnh chân dung chưa khớp với ảnh CCCD."
                : face.reason().strip());
        int remaining = faceChecks.fail(role, idHash, String.format(Locale.US,
                "Chuyển duyệt thủ công sau %d lần đối chiếu khuôn mặt chưa khớp (lần cuối %.1f%%): %s",
                UserService.MAX_FACE_VERIFY_ATTEMPTS, normalizedSimilarity, failReason));
        return remaining == 0
                ? faceResponse(FaceCheckStatus.MANUAL_REVIEW, 0)
                : new PublicRegistrationDtos.VerifyFaceResponse(FaceCheckStatus.RETRY, remaining, failReason);
    }

    @Transactional
    public PublicRegistrationDtos.RegisterWithKycResponse registerWithKyc(
            PublicRegistrationDtos.RegisterWithKycRequest request) {
        Role role = validateSignupRole(request.role());
        String email = request.email().strip().toLowerCase(Locale.ROOT);
        String phone = PhoneNumbers.toE164(request.phone().strip());
        String fullName = request.fullName().strip();
        String idNo = normalizeIdNumber(request.idNumber());

        RegistrationFaceCheck faceCheck = faceConfigured()
                ? faceChecks.lockForRegistration(role, sha256(idNo.getBytes(StandardCharsets.UTF_8))).orElse(null)
                : null;

        // 1. Email, CCCD and phone must be free before any external user is created
        if (users.findByEmailIgnoreCaseAndDeletedAtIsNull(email).isPresent()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "EMAIL_ALREADY_EXISTS",
                    "Email này đã được đăng ký. Vui lòng chuyển sang mục Đăng nhập.",
                    Map.of("email", "Email này đã có tài khoản. Hãy chuyển sang Đăng nhập.")
            );
        }
        ensureCccdNotUsed(idNo, role);
        if (users.existsByPhoneAndRoleAndDeletedAtIsNull(phone, role)) {
            throw UserService.duplicatePhone(role);
        }

        // 2. Validate 3 images
        DecodedImage frontImg = decodeBase64Image(request.idFrontBase64(), "Ảnh mặt trước CCCD không hợp lệ.");
        DecodedImage backImg = decodeBase64Image(request.idBackBase64(), "Ảnh mặt sau CCCD không hợp lệ.");
        DecodedImage selfieImg = decodeBase64Image(request.selfieBase64(), "Ảnh chân dung xác thực không hợp lệ.");

        // 3. The face was already compared by verifyFace; only accept that result for the same photos
        Instant now = clock.instant();
        LocalDate extractedDob = null;
        boolean autoApproved = false;
        String reviewNote = null;
        if (faceConfigured()) {
            requireFaceCheck(faceCheck, frontImg, selfieImg);
            if (faceCheck.getOcrFullName() != null && !faceCheck.getOcrFullName().isBlank()) {
                ensureNameMatches(fullName, faceCheck.getOcrFullName());
            }
            extractedDob = faceCheck.getOcrDateOfBirth();
            autoApproved = faceCheck.getStatus() == FaceCheckStatus.PASSED;
            reviewNote = faceCheck.getNote();
        }

        // 4. Create confirmed user in Supabase Auth (no OTP needed at signup)
        UUID userId = supabaseAdminAuth.createConfirmedEmailUser(
                email, role, users::existsByIdAndDeletedAtIsNull);

        // #20: Nếu bước lưu ảnh hoặc lưu DB lỗi -> tự động xóa user vừa tạo trên Supabase Auth để không để lại rác
        User user;
        try {
            // 5. Store the 3 private KYC images under kyc/{userId}/...
            String frontKey = StorageKeys.kycKey(userId, frontImg.mime());
            String backKey = StorageKeys.kycKey(userId, backImg.mime());
            String selfieKey = StorageKeys.kycKey(userId, selfieImg.mime());
            storage.put(ObjectStorage.Visibility.PRIVATE, frontKey, frontImg.bytes(), frontImg.mime());
            storage.put(ObjectStorage.Visibility.PRIVATE, backKey, backImg.bytes(), backImg.mime());
            storage.put(ObjectStorage.Visibility.PRIVATE, selfieKey, selfieImg.bytes(), selfieImg.mime());

            // 6. Persist User with fixed role and KYC status
            user = new User(userId, role, fullName, phone, email, now);
            user.recordKycSubmissionDraft(fullName, idNo, frontKey, backKey, selfieKey, extractedDob, now);
            if (autoApproved) {
                user.approveKyc(null, reviewNote, now);
            } else {
                user.markPendingManualReview(reviewNote, now);
            }
            users.save(user);
            if (faceCheck != null) {
                faceChecks.delete(faceCheck);
            }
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

    private boolean ocrConfigured() {
        return geminiKyc != null && geminiKyc.isConfigured();
    }

    private boolean faceConfigured() {
        return faceVerification != null && faceVerification.isConfigured();
    }

    private void ensureCccdNotUsed(String idNo, Role role) {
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
    }

    private static void requireFaceCheck(@Nullable RegistrationFaceCheck check, DecodedImage front, DecodedImage selfie) {
        boolean usable = check != null
                && sha256(front.bytes()).equals(check.getFrontHash())
                && switch (check.getStatus()) {
            case PASSED -> sha256(selfie.bytes()).equals(check.getSelfieHash());
            case MANUAL_REVIEW -> true; // an admin compares the photos
            case RETRY -> false;
        };
        if (!usable) {
            String message = "Vui lòng chụp lại ảnh chân dung để hệ thống đối chiếu trước khi đăng ký.";
            throw new ApiException(HttpStatus.CONFLICT, "FACE_CHECK_REQUIRED", message,
                    Map.of("selfieBase64", message));
        }
    }

    private static void ensureNameMatches(String fullName, String ocrFullName) {
        var nameMatch = KycFieldMatcher.matchFullName(fullName, ocrFullName);
        if (!nameMatch.isAccepted()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "KYC_FIELD_MISMATCH",
                    nameMatch.detail(), Map.of("fullName", nameMatch.detail()));
        }
    }

    private static PublicRegistrationDtos.VerifyFaceResponse faceResponse(FaceCheckStatus status, int remaining) {
        return new PublicRegistrationDtos.VerifyFaceResponse(status, remaining,
                status == FaceCheckStatus.PASSED
                        ? "Khuôn mặt khớp với ảnh trên CCCD."
                        : "Hệ thống chưa tự xác nhận được khuôn mặt. Bạn vẫn đăng ký được, hồ sơ sẽ chờ quản trị viên duyệt.");
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** What the front of the CCCD says, kept so a new selfie does not need another reading. */
    private record CccdFacts(String fullName, LocalDate dateOfBirth) { }

    private CccdFacts readFrontCccd(DecodedImage frontImg, String fullName, String idNo) {
        var ocr = geminiKyc.extractDocumentData(frontImg.bytes(), frontImg.mime(), KycDocType.CCCD_FRONT);
        if (ocr == null || !ocr.isValidFormat()) {
            String reason = ocr != null && ocr.validationError() != null && !ocr.validationError().isBlank()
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

        return new CccdFacts(ocr.fullName(), KycFieldMatcher.parseIsoDateSafe(ocr.dateOfBirth()));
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