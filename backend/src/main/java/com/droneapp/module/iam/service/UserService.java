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
import com.droneapp.module.kyc.service.GeminiKycService;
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
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class UserService {
    private static final Logger log = LoggerFactory.getLogger(UserService.class);
    public static final double AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD = 85.0;

    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final ObjectStorage storage;
    private final Clock clock;
    private final GeminiKycService geminiKyc;
    private final AuditLogRepository auditLogs;

    public UserService(UserRepository users, PartnerProfileRepository partners,
                       ObjectStorage storage, Clock clock) {
        this(users, partners, storage, clock, null, null);
    }

    @Autowired
    public UserService(UserRepository users, PartnerProfileRepository partners,
                       ObjectStorage storage, Clock clock,
                       @Nullable GeminiKycService geminiKyc, @Nullable AuditLogRepository auditLogs) {
        this.users = users;
        this.partners = partners;
        this.storage = storage;
        this.clock = clock;
        this.geminiKyc = geminiKyc;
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
            nextPhone = null;
        } else {
            nextPhone = PhoneNumbers.toE164(request.phone().strip());
            users.findByPhoneAndDeletedAtIsNull(nextPhone).ifPresent(existing -> {
                if (!existing.getId().equals(userId)) {
                    throw new ApiException(
                            HttpStatus.CONFLICT,
                            "DUPLICATE_PHONE",
                            "Số điện thoại này đã được liên kết với một tài khoản khác.");
                }
            });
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

        String idNo = request.idNumber().strip();
        boolean duplicateId = users.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusNot(
                idNo, userId, KycStatus.REJECTED);
        if (duplicateId) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DUPLICATE_ID_NUMBER",
                    "Số CCCD này đã được đăng ký bởi một tài khoản khác."
            );
        }

        validateKycKey(userId, request.idFrontKey(), "Ảnh mặt trước CCCD không hợp lệ.");
        validateKycKey(userId, request.idBackKey(), "Ảnh mặt sau CCCD không hợp lệ.");
        validateKycKey(userId, request.selfieKey(), "Ảnh chân dung xác thực không hợp lệ.");

        Instant now = clock.instant();
        user.submitKyc(
                request.fullName(),
                idNo,
                request.idFrontKey(),
                request.idBackKey(),
                request.selfieKey(),
                now
        );

        tryAutoApproveWithGeminiAi(user, request.idFrontKey(), request.selfieKey(), now);
        return toResponse(user);
    }

    private void tryAutoApproveWithGeminiAi(User user, String idFrontKey, String selfieKey, Instant now) {
        if (geminiKyc == null || !geminiKyc.isConfigured()) {
            return;
        }
        try {
            var actor = new Actor(user.getId(), user.getRole());
            var face = geminiKyc.compareFacesFromStorage(actor, idFrontKey, selfieKey);
            log.info("kyc.ai submit-check userId={} isMatch={} similarity={} bothIdCard={}",
                    user.getId(), face.isMatch(), face.similarity(), face.isBothImgIDCard());

            if (face.isMatch()
                    && !face.isBothImgIDCard()
                    && face.similarity() >= AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD) {
                String note = String.format(Locale.US,
                        "AI tự động duyệt (khớp khuôn mặt %.1f%%): %s",
                        face.similarity(),
                        face.reason() == null ? "Khuôn mặt trùng khớp CCCD." : face.reason().strip());
                user.approveKyc(null, note, now);
                if (auditLogs != null) {
                    auditLogs.save(new AuditLog(
                            null,
                            ActorType.SYSTEM,
                            "KYC_AI_AUTO_APPROVED",
                            "USER_KYC",
                            user.getId(),
                            "{\"kycStatus\":\"PENDING\"}",
                            String.format(Locale.US,
                                    "{\"kycStatus\":\"APPROVED\",\"similarity\":%.1f}",
                                    face.similarity()),
                            note,
                            null,
                            now
                    ));
                }
            } else {
                log.info("kyc.ai manual-review-needed userId={} isMatch={} similarity={} bothIdCard={} reason={}",
                        user.getId(), face.isMatch(), face.similarity(), face.isBothImgIDCard(), face.reason());
            }
        } catch (RuntimeException ex) {
            log.warn("kyc.ai auto-approve fallback to manual review userId={} reason={}",
                    user.getId(), ex.getMessage());
        }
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

    public static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User does not exist.");
    }
}
