package com.droneapp.module.iam.service;

import com.droneapp.module.iam.dto.KycDtos;
import com.droneapp.module.iam.dto.UserProfileDtos;
import com.droneapp.module.iam.dto.UserResponse;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.FaceVerificationService;
import com.droneapp.module.kyc.service.GeminiFaceVerificationService;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.module.kyc.service.KycFieldMatcher;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.droneapp.shared.util.PhoneNumbers;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class UserService {
    private static final Logger log = LoggerFactory.getLogger(UserService.class);
    public static final double AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD = 85.0;
    public static final int MAX_FACE_VERIFY_ATTEMPTS = 3;
    public static final List<KycStatus> LOCKED_ID_NUMBER_STATUSES = List.of(KycStatus.PENDING, KycStatus.APPROVED);

    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final ObjectStorage storage;
    private final Clock clock;
    private final GeminiKycService geminiKyc;
    private final FaceVerificationService faceVerification;
    private final AuditLogRepository auditLogs;

    public UserService(UserRepository users, PartnerProfileRepository partners,
            ObjectStorage storage, Clock clock) {
        this(users, partners, storage, clock, null, null, null);
    }

    public UserService(UserRepository users, PartnerProfileRepository partners,
            ObjectStorage storage, Clock clock,
            @Nullable GeminiKycService geminiKyc, @Nullable AuditLogRepository auditLogs) {
        this(users, partners, storage, clock, geminiKyc,
                geminiKyc != null ? new GeminiFaceVerificationService(geminiKyc) : null,
                auditLogs);
    }

    @Autowired
    public UserService(UserRepository users, PartnerProfileRepository partners,
            ObjectStorage storage, Clock clock,
            @Nullable GeminiKycService geminiKyc,
            @Nullable FaceVerificationService faceVerification,
            @Nullable AuditLogRepository auditLogs) {
        this.users = users;
        this.partners = partners;
        this.storage = storage;
        this.clock = clock;
        this.geminiKyc = geminiKyc;
        this.faceVerification = faceVerification;
        this.auditLogs = auditLogs;
    }

    @Transactional(readOnly = true)
    public UserResponse get(UUID id) {
        return toResponse(users.findById(Objects.requireNonNull(id)).orElseThrow(UserService::notFound));
    }

    @Transactional
    public UserResponse rename(UUID id, String fullName) {
        var user = users.lockById(id).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "This account is locked.");
        }
        user.rename(fullName);
        return toResponse(user);
    }

    @Transactional
    public UserResponse updateProfile(UUID id, UserProfileDtos.UpdateProfileRequest request) {
        UUID userId = Objects.requireNonNull(id);
        var user = users.lockById(userId).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
        }

        String nextPhone;
        if (request.phone() == null) {
            nextPhone = user.getPhone();
        } else if (request.phone().isBlank()) {
            // #22: Không cho xóa trống số điện thoại nếu tài khoản đã có SĐT
            if (user.getPhone() != null && !user.getPhone().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PHONE_REQUIRED",
                        "Số điện thoại là thông tin bắt buộc, không thể xóa trống.");
            }
            nextPhone = null;
        } else {
            nextPhone = PhoneNumbers.toE164(request.phone().strip());
            ensurePhoneNotUsed(nextPhone, user);
        }

        String nextEmail;
        if (request.email() == null) {
            nextEmail = user.getEmail();
        } else if (request.email().isBlank()) {
            nextEmail = null;
        } else {
            nextEmail = request.email().strip().toLowerCase(Locale.ROOT);
            users.findByEmailIgnoreCaseAndDeletedAtIsNull(nextEmail).ifPresent(existing -> {
                if (!existing.getId().equals(userId)) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "DUPLICATE_EMAIL",
                            "Địa chỉ email này đã được liên kết với một tài khoản khác.");
                }
            });
        }

        if (nextPhone == null && nextEmail == null) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "CONTACT_REQUIRED",
                    "Hồ sơ phải có ít nhất Số điện thoại hoặc Email liên hệ.");
        }

        String nextAvatarUrl = request.avatarUrl() == null ? user.getAvatarUrl() : request.avatarUrl();

        user.updateProfile(
                request.fullName(),
                nextPhone,
                nextEmail,
                nextAvatarUrl,
                request.province(),
                request.addressText(),
                clock.instant());
        return toResponse(user);
    }

    @Transactional
    public void updatePushToken(UUID id, String expoPushToken) {
        UUID userId = Objects.requireNonNull(id);
        var user = users.lockById(userId).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
        }
        user.updateExpoPushToken(expoPushToken, clock.instant());
    }

    @Transactional
    public UserResponse submitKyc(UUID id, KycDtos.SubmitKycRequest request) {
        UUID userId = Objects.requireNonNull(id);
        var user = users.lockById(userId).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
        }
        if (user.getKycStatus() == KycStatus.PENDING) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "KYC_PENDING_MANUAL_REVIEW",
                    "Hồ sơ của bạn đang chờ quản trị viên duyệt thủ công. Vui lòng chờ kết quả.");
        }
        // #18: Chặn người đã xác thực KYC nộp lại để tránh mất trạng thái APPROVED khi
        // sai mặt
        if (user.isKycApproved()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "KYC_ALREADY_APPROVED",
                    "Tài khoản của bạn đã được xác thực danh tính, không cần nộp lại KYC.");
        }

        String fullName = request.fullName().strip();
        String idNo = request.idNumber().strip();
        String frontKey = request.idFrontKey().strip();
        String backKey = request.idBackKey().strip();
        String selfieKey = request.selfieKey().strip();

        if (user.isKycApproved()
                && user.getKycIdNumber() != null
                && !user.getKycIdNumber().equalsIgnoreCase(idNo)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "KYC_ID_NUMBER_MISMATCH",
                    "Số CCCD không khớp với số CCCD đã được xác thực của tài khoản này.");
        }
        boolean duplicateId = users.existsByKycIdNumberIgnoreCaseAndRoleAndIdNotAndDeletedAtIsNullAndKycStatusIn(
                idNo, user.getRole(), userId, LOCKED_ID_NUMBER_STATUSES);
        if (duplicateId) {
            String dupMsg = duplicateCccdMessageForRole(user.getRole());
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_ID_NUMBER",
                    dupMsg,
                    Map.of("idNumber", dupMsg));
        }

        String phone = request.phone() == null ? user.getPhone() : PhoneNumbers.toE164(request.phone());
        if (phone == null) {
            String message = "Vui lòng nhập số điện thoại.";
            throw new ApiException(HttpStatus.BAD_REQUEST, "PHONE_REQUIRED", message, Map.of("phone", message));
        }
        ensurePhoneNotUsed(phone, user);

        validateKycKey(userId, frontKey, "Ảnh mặt trước CCCD không hợp lệ.");
        validateKycKey(userId, backKey, "Ảnh mặt sau CCCD không hợp lệ.");
        validateKycKey(userId, selfieKey, "Ảnh chân dung xác thực không hợp lệ.");

        // Chống double-submit cùng ảnh selfie vừa thất bại (tránh trừ sai lượt thử của
        // người dùng)
        if (user.getKycStatus() == KycStatus.RETRY_REQUIRED
                && selfieKey.equals(user.getKycLastFailedSelfieKey())
                && frontKey.equals(user.getKycLastFailedFrontKey())) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "NEW_SELFIE_REQUIRED",
                    "Vui lòng chụp ảnh chân dung mới rõ mặt hơn trước khi thử lại.");
        }

        Instant now = clock.instant();

        user.updatePhone(phone, now);

        // Fallback khi môi trường dev/test chưa cấu hình mô hình đối chiếu khuôn mặt: chuyển thẳng PENDING chờ Admin duyệt
        boolean faceReady = faceVerification != null && faceVerification.isConfigured();
        boolean ocrReady = geminiKyc != null && geminiKyc.isConfigured();
        if (!faceReady) {
            user.recordKycSubmissionDraft(fullName, idNo, frontKey, backKey, selfieKey, null, now);
            user.markPendingManualReview(null, now);
            return toResponse(user);
        }

        var actor = new Actor(user.getId(), user.getRole());

        // #19: Nếu dịch vụ OCR / đối chiếu khuôn mặt lỗi tạm thời (429/502/503) -> không chặn người
        // dùng, chuyển PENDING duyệt tay
        LocalDate extractedDob = null;
        com.droneapp.module.kyc.dto.KycAiDtos.FaceCompareResult face;
        try {
            // Bước A: Quét OCR CCCD mặt trước & đối chiếu Họ tên + Số CCCD (chỉ chạy khi Gemini được cấu hình)
            if (ocrReady) {
                extractedDob = verifyCccdFrontFields(actor, frontKey, fullName, idNo);
            }
            // Bước B: Đối chiếu khuôn mặt CCCD mặt trước vs ảnh chân dung Selfie qua FaceVerificationService
            var frontObj = storage.get(ObjectStorage.Visibility.PRIVATE, frontKey)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CCCD_IMAGE_NOT_FOUND",
                            "Không tìm thấy ảnh CCCD mặt trước."));
            var selfieObj = storage.get(ObjectStorage.Visibility.PRIVATE, selfieKey)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SELFIE_IMAGE_NOT_FOUND",
                            "Không tìm thấy ảnh chân dung Selfie."));
            face = faceVerification.compareFaces(
                    frontObj.bytes(), frontObj.contentType(),
                    selfieObj.bytes(), selfieObj.contentType());
        } catch (ApiException ex) {
            if (ex.getStatus().is5xxServerError() || ex.getStatus() == HttpStatus.TOO_MANY_REQUESTS) {
                log.warn("kyc.ai temporary-error fallback-pending userId={} code={}", user.getId(), ex.getCode());
                user.recordKycSubmissionDraft(fullName, idNo, frontKey, backKey, selfieKey, null, now);
                user.markPendingManualReview("Hệ thống kiểm tra CCCD tạm thời bận — chuyển Quản trị viên duyệt thủ công.",
                        now);
                return toResponse(user);
            }
            throw ex;
        }
        double normalizedSimilarity = GeminiKycService.normalizeSimilarity(face.similarity());
        log.info("kyc.ai submit-check userId={} isMatch={} rawSimilarity={} similarity={} bothIdCard={} threshold={} attemptsBefore={} reason={}",
                user.getId(), face.isMatch(), face.similarity(), normalizedSimilarity,
                face.isBothImgIDCard(), AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD,
                user.getKycFaceAttempts(), face.reason());

        user.recordKycSubmissionDraft(fullName, idNo, frontKey, backKey, selfieKey, extractedDob, now);

        if (face.isMatch()
                && !face.isBothImgIDCard()
                && normalizedSimilarity >= AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD) {
            String note = String.format(Locale.US,
                    "Hệ thống tự động duyệt (khớp khuôn mặt %.1f%%): %s",
                    normalizedSimilarity,
                    face.reason() == null ? "Khuôn mặt trùng khớp CCCD." : face.reason().strip());
            user.approveKyc(null, note, now);
            recordKycAudit(
                    user,
                    "KYC_AI_AUTO_APPROVED",
                    "{\"kycStatus\":\"CHECKING\"}",
                    String.format(Locale.US, "{\"kycStatus\":\"APPROVED\",\"similarity\":%.1f}", normalizedSimilarity),
                    note,
                    now);
            return toResponse(user);
        }

        String failReason = face.isBothImgIDCard()
                ? "Cả hai ảnh đều là ảnh thẻ CCCD, vui lòng chụp ảnh chân dung thật."
                : (face.reason() == null || face.reason().isBlank()
                        ? "Khuôn mặt trên ảnh chân dung chưa khớp với ảnh CCCD."
                        : face.reason().strip());

        boolean escalated = user.recordFaceVerifyFailure(
                MAX_FACE_VERIFY_ATTEMPTS, frontKey, selfieKey, normalizedSimilarity, failReason, now);

        if (escalated) {
            log.info("kyc.ai escalated-manual-review userId={} attempts={} similarity={}",
                    user.getId(), user.getKycFaceAttempts(), normalizedSimilarity);
            recordKycAudit(
                    user,
                    "KYC_ESCALATED_MANUAL_REVIEW",
                    "{\"kycStatus\":\"RETRY_REQUIRED\"}",
                    String.format(Locale.US,
                            "{\"kycStatus\":\"PENDING\",\"attempts\":%d,\"similarity\":%.1f}",
                            user.getKycFaceAttempts(), normalizedSimilarity),
                    user.getKycNote(),
                    now);
        } else {
            log.info("kyc.ai face-retry-required userId={} attempts={}/{} similarity={}",
                    user.getId(), user.getKycFaceAttempts(), MAX_FACE_VERIFY_ATTEMPTS, normalizedSimilarity);
            recordKycAudit(
                    user,
                    "KYC_FACE_VERIFY_FAILED",
                    "{\"kycStatus\":\"RETRY_REQUIRED\"}",
                    String.format(Locale.US,
                            "{\"kycStatus\":\"RETRY_REQUIRED\",\"attempts\":%d,\"similarity\":%.1f}",
                            user.getKycFaceAttempts(), normalizedSimilarity),
                    user.getKycNote(),
                    now);
        }

        return toResponse(user);
    }

    private void ensurePhoneNotUsed(String phone, User user) {
        if (users.existsByPhoneAndRoleAndIdNotAndDeletedAtIsNull(phone, user.getRole(), user.getId())) {
            throw duplicatePhone(user.getRole());
        }
    }

    /**
     * One phone number may have one customer account and one pilot account, like
     * the CCCD.
     */
    public static ApiException duplicatePhone(Role role) {
        String message = switch (role) {
            case FARMER -> "Số điện thoại này đã có tài khoản Khách hàng. Vui lòng dùng số khác.";
            case PARTNER -> "Số điện thoại này đã có tài khoản Phi công. Vui lòng dùng số khác.";
            default -> "Số điện thoại này đã được liên kết với một tài khoản khác.";
        };
        return new ApiException(HttpStatus.CONFLICT, "DUPLICATE_PHONE", message, Map.of("phone", message));
    }

    private LocalDate verifyCccdFrontFields(Actor actor, String frontKey, String fullName, String idNo) {
        var ocr = geminiKyc.extractDocumentFromStorage(actor, frontKey, KycDocType.CCCD_FRONT);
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
                    Map.of("idFrontKey", reason));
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
            unreadableErrors.putIfAbsent("idFrontKey",
                    "Ảnh CCCD mặt trước chưa đủ rõ để đọc Họ tên và Số CCCD. Vui lòng chụp lại.");
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "KYC_DOCUMENT_UNREADABLE",
                    "Ảnh CCCD mặt trước bị mờ, không đọc được đầy đủ Họ tên hoặc Số CCCD. Vui lòng chụp lại rõ nét hơn.",
                    unreadableErrors);
        }

        Map<String, String> mismatchErrors = new LinkedHashMap<>();
        if (!nameMatch.isAccepted()) {
            mismatchErrors.put("fullName", nameMatch.detail());
        }
        if (!idMatch.isAccepted()) {
            mismatchErrors.put("idNumber", idMatch.detail());
        }
        if (!mismatchErrors.isEmpty()) {
            String summary = String.join(" ", mismatchErrors.values());
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "KYC_FIELD_MISMATCH",
                    summary,
                    mismatchErrors);
        }

        if (nameMatch.level() == KycFieldMatcher.MatchLevel.SOFT_MATCH) {
            log.info("kyc.ai soft-name-match userId={} user='{}' ocr='{}'",
                    actor.userId(), nameMatch.normalizedUser(), nameMatch.normalizedOcr());
        }
        return KycFieldMatcher.parseIsoDateSafe(ocr.dateOfBirth());
    }

    private void recordKycAudit(User user, String action, String oldState, String newState, String note, Instant now) {
        if (auditLogs == null) {
            return;
        }
        auditLogs.save(new AuditLog(
                null,
                ActorType.SYSTEM,
                action,
                "USER_KYC",
                user.getId(),
                oldState,
                newState,
                note,
                null,
                now
        ));
    }

    private void validateKycKey(UUID ownerId, String rawKey, String errorMessage) {
        String key = rawKey == null ? null : rawKey.strip();
        if (!StorageKeys.isKycKeyOf(ownerId, key) || !storage.exists(ObjectStorage.Visibility.PRIVATE, key)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_KYC_DOCUMENT", errorMessage);
        }
    }

    @Transactional(readOnly = true)
    public UserResponse toResponse(User user) {
        PartnerType type = null;
        if (user.getRole() == Role.PARTNER) {
            PartnerProfile profile = partners.findById(Objects.requireNonNull(user.getId())).orElse(null);
            if (profile != null) {
                type = profile.getPartnerType();
            }
        }
        return UserResponse.from(user, type);
    }

    public static String duplicateCccdMessageForRole(Role role) {
        if (role == Role.PARTNER || role == Role.PILOT) {
            return "CCCD này đã có tài khoản phi công. Hãy đăng nhập tài khoản đó.";
        }
        return "CCCD này đã có tài khoản khách hàng. Hãy đăng nhập tài khoản đó.";
    }

    @Transactional(readOnly = true)
    public java.util.Optional<String> checkDuplicateCccdForSameRole(UUID userId, Role role, String rawIdNumber) {
        if (userId == null || role == null || rawIdNumber == null || rawIdNumber.isBlank()) {
            return java.util.Optional.empty();
        }
        String digits = rawIdNumber.replaceAll("\\D", "");
        String normalized = (digits.length() >= 9 && digits.length() <= 12) ? digits : rawIdNumber.strip();
        boolean duplicate = users.existsByKycIdNumberIgnoreCaseAndRoleAndIdNotAndDeletedAtIsNullAndKycStatusIn(
                normalized, role, userId, LOCKED_ID_NUMBER_STATUSES);
        return duplicate ? java.util.Optional.of(duplicateCccdMessageForRole(role)) : java.util.Optional.empty();
    }

    public static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User does not exist.");
    }
}
