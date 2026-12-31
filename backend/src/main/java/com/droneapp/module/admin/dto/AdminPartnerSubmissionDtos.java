// Phiên bản 0.1 (31/12/2026): thêm giấy phép mới, giấy phép bay, nguồn ngày sinh.
package com.droneapp.module.admin.dto;

import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class AdminPartnerSubmissionDtos {
    private AdminPartnerSubmissionDtos() { }

    public record SubmissionRow(
            UUID partnerId,
            String displayName,
            PartnerType partnerType,
            String contactPhone,
            String email,
            String province,
            KycStatus kycStatus,
            VerificationStatus verificationStatus,
            OperationalStatus operationalStatus,
            long droneCount,
            long pendingDroneCount,
            boolean hasPendingPaper,
            Instant updatedAt,
            Instant reviewedAt
    ) { }

    /** {@code version} must be sent back with the review, so a changed submission cannot be decided unseen. */
    public record SubmissionDetail(
            UUID partnerId,
            String displayName,
            PartnerType partnerType,
            String fullName,
            String contactPhone,
            String email,
            LocalDate dateOfBirth,
            /* false: CCCD không đọc được ngày sinh, phi công tự nhập nên Admin phải so với ảnh CCCD. */
            boolean dateOfBirthFromIdCard,
            String province,
            String addressText,
            Double baseLat,
            Double baseLng,
            BigDecimal serviceRadiusKm,
            String serviceAreaGeojson,
            KycStatus kycStatus,
            VerificationStatus verificationStatus,
            OperationalStatus operationalStatus,
            String reviewNote,
            UUID reviewedById,
            String reviewedByName,
            Instant reviewedAt,
            Instant updatedAt,
            Long version,
            PartnerDtos.LicenseInfoResponse license,
            PartnerDtos.FlightPermitInfoResponse flightPermit,
            PartnerDtos.LicenseInfoResponse licenseUpdate,
            PartnerDtos.FlightPermitInfoResponse flightPermitUpdate,
            List<DroneSubmission> drones
    ) { }

    public record DroneSubmission(Long version, PartnerDtos.DroneResponse info) { }

    public record ReviewRequest(
            @NotNull ReviewDecision decision,
            @Size(max = 1000) String reason,
            @NotNull Long version
    ) { }
}
