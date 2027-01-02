package com.droneapp.module.admin.dto;

import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.LicenseClass;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class AdminPartnerDtos {
    private AdminPartnerDtos() { }

    public record PageResponse<T>(
            List<T> items,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) { }

    public record PartnerSummaryRow(
            UUID partnerId,
            String displayName,
            String contactPhone,
            LocalDate dateOfBirth,
            String province,
            VerificationStatus verificationStatus,
            OperationalStatus operationalStatus,
            String stateLabel,
            String licenseNo,
            LicenseClass licenseClass,
            LocalDate licenseExpiryDate,
            int droneCount,
            int approvedDroneCount,
            Instant createdAt,
            Instant verifiedAt
    ) { }

    public record PartnerDocumentRow(
            UUID id,
            PartnerDocumentType documentType,
            String documentNo,
            LicenseClass licenseClass,
            String issuingAuthority,
            LocalDate issuedDate,
            LocalDate expiryDate,
            String storageKey,
            DocumentReviewStatus reviewStatus,
            String reviewNote,
            Instant reviewedAt,
            Instant createdAt
    ) { }

    public record PartnerDetailResponse(
            PartnerDtos.PartnerMeResponse profile,
            List<PartnerDocumentRow> documents
    ) { }

    public record CropRejection(
            @NotNull DroneCropType cropType,
            @NotBlank @Size(max = 500) String reason
    ) { }

    public record ReviewRequest(
            @NotNull ReviewDecision decision,
            @Size(max = 1000) String reason,
            @Valid List<CropRejection> rejectedCrops
    ) {
        public ReviewRequest(ReviewDecision decision, String reason) {
            this(decision, reason, null);
        }
    }

    public record UpdateOperationalStatusRequest(
            @NotNull OperationalStatus operationalStatus,
            @Size(max = 1000) String reason
    ) { }
}
