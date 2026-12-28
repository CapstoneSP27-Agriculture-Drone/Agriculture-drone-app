package com.droneapp.module.admin.dto;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.partner.enums.ReviewDecision;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class AdminKycDtos {
    private AdminKycDtos() { }

    public record SubmissionRow(
            UUID userId,
            Role role,
            String fullName,
            String phone,
            String email,
            String idNumber,
            KycStatus kycStatus,
            Instant updatedAt,
            Instant reviewedAt
    ) {
        public static SubmissionRow from(User user) {
            return new SubmissionRow(user.getId(), user.getRole(), user.getFullName(), user.getPhone(), user.getEmail(),
                    user.getKycIdNumber(), user.getKycStatus(), user.getUpdatedAt(), user.getKycReviewedAt());
        }
    }

    /** {@code version} must be sent back with the review, so a changed submission cannot be decided unseen. */
    public record SubmissionDetail(
            UUID userId,
            Role role,
            String fullName,
            String phone,
            String email,
            String idNumber,
            KycStatus kycStatus,
            String idFrontKey,
            String idBackKey,
            String selfieKey,
            String reviewNote,
            UUID reviewedById,
            String reviewedByName,
            Instant reviewedAt,
            Instant updatedAt,
            Long version
    ) {
        public static SubmissionDetail from(User user) {
            User reviewer = user.getKycReviewedBy();
            return new SubmissionDetail(user.getId(), user.getRole(), user.getFullName(), user.getPhone(), user.getEmail(),
                    user.getKycIdNumber(), user.getKycStatus(), user.getKycFrontKey(), user.getKycBackKey(),
                    user.getKycSelfieKey(), user.getKycNote(),
                    reviewer == null ? null : reviewer.getId(),
                    reviewer == null ? null : reviewer.getFullName(),
                    user.getKycReviewedAt(), user.getUpdatedAt(), user.getVersion());
        }
    }

    public record ReviewRequest(
            @NotNull ReviewDecision decision,
            @Size(max = 1000) String reason,
            @NotNull Long version
    ) { }
}
