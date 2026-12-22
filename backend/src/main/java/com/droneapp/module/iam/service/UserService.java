package com.droneapp.module.iam.service;

import com.droneapp.module.iam.dto.KycDtos;
import com.droneapp.module.iam.dto.UserResponse;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Objects;
import java.util.UUID;

@Service
public class UserService {
    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final ObjectStorage storage;
    private final Clock clock;

    public UserService(UserRepository users, PartnerProfileRepository partners,
                       ObjectStorage storage, Clock clock) {
        this.users = users;
        this.partners = partners;
        this.storage = storage;
        this.clock = clock;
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
    public UserResponse updateProfile(UUID id, String fullName, String email,
                                      String avatarUrl, String province, String addressText) {
        var user = users.lockById(id).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "This account is locked.");
        }
        user.updateProfile(fullName, email, avatarUrl, province, addressText);
        return toResponse(user);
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

        user.submitKyc(
                request.fullName(),
                idNo,
                request.idFrontKey(),
                request.idBackKey(),
                request.selfieKey(),
                clock.instant()
        );
        return toResponse(user);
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
