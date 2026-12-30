package com.droneapp.module.admin.dto;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class AdminAccountDtos {
    private AdminAccountDtos() { }

    public record AccountRow(
            UUID id,
            String fullName,
            String phone,
            String email,
            Role role,
            AccountStatus status,
            KycStatus kycStatus,
            Instant createdAt
    ) {
        public static AccountRow from(User user) {
            return new AccountRow(user.getId(), user.getFullName(), user.getPhone(), user.getEmail(),
                    user.getRole(), user.getStatus(), user.getKycStatus(), user.getCreatedAt());
        }
    }

    /**
     * {@code assignableRoles}: roles the calling admin may switch this account to; empty when none.
     * {@code version} must be sent back with a role change, so a changed account cannot be edited unseen.
     */
    public record AccountDetail(
            UUID id,
            String fullName,
            String phone,
            String email,
            Role role,
            AccountStatus status,
            KycStatus kycStatus,
            String province,
            String addressText,
            Instant createdAt,
            Instant updatedAt,
            Long version,
            List<Role> assignableRoles
    ) { }

    public record ChangeRoleRequest(
            @NotNull Role role,
            @Size(max = 1000) String reason,
            @NotNull Long version
    ) { }
}
