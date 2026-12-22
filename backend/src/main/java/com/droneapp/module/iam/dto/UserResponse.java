package com.droneapp.module.iam.dto;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.AppRole;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.partner.enums.PartnerType;

import java.time.Instant;
import java.util.UUID;

public record UserResponse(
        UUID id,
        String fullName,
        String phone,
        String email,
        String avatarUrl,
        Role role,
        AppRole appRole,
        AccountStatus status,
        KycStatus kycStatus,
        String kycIdNumber,
        String kycFrontKey,
        String kycBackKey,
        String kycSelfieKey,
        String kycNote,
        Instant kycReviewedAt,
        String province,
        String addressText,
        Instant createdAt) {

    public static UserResponse from(User user, PartnerType partnerType) {
        return new UserResponse(
                user.getId(),
                user.getFullName(),
                user.getPhone(),
                user.getEmail(),
                user.getAvatarUrl(),
                user.getRole(),
                AppRole.of(user.getRole(), partnerType),
                user.getStatus(),
                user.getKycStatus(),
                user.getKycIdNumber(),
                user.getKycFrontKey(),
                user.getKycBackKey(),
                user.getKycSelfieKey(),
                user.getKycNote(),
                user.getKycReviewedAt(),
                user.getProvince(),
                user.getAddressText(),
                user.getCreatedAt());
    }
}
