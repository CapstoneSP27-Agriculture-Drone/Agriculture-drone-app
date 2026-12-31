// Phiên bản 0.1 (31/12/2026): trả thêm giấy phép mới gửi.
package com.droneapp.module.partner.dto;

import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.LicenseClass;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class PartnerDtos {
    private PartnerDtos() { }

    public record SubmitFlightProfileRequest(
            @NotBlank @Size(max = 150) String displayName,
            @NotBlank @Size(max = 20) String contactPhone,
            @NotNull LocalDate dateOfBirth,
            @NotBlank @Size(max = 60) String licenseNo,
            @NotNull LicenseClass licenseClass,
            LocalDate licenseIssuedDate,
            @NotNull LocalDate licenseExpiryDate,
            @NotBlank @Size(max = 500) String licenseStorageKey,
            @Size(max = 150) String issuingAuthority,
            @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double baseLat,
            @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double baseLng,
            @NotNull @DecimalMin(value = "0.1") @DecimalMax(value = "300.0") BigDecimal serviceRadiusKm,
            @Size(max = 20000) String serviceAreaGeojson,
            @Size(max = 100) String province,
            @Size(max = 1000) String addressText,
            @Size(max = 60) String flightPermitNo,
            LocalDate flightPermitExpiryDate,
            @Size(max = 500) String flightPermitStorageKey,
            @Size(max = 20) String idNumber
    ) {
        public SubmitFlightProfileRequest(
                String displayName,
                String contactPhone,
                LocalDate dateOfBirth,
                String licenseNo,
                LicenseClass licenseClass,
                LocalDate licenseIssuedDate,
                LocalDate licenseExpiryDate,
                String licenseStorageKey,
                String issuingAuthority,
                Double baseLat,
                Double baseLng,
                BigDecimal serviceRadiusKm,
                String serviceAreaGeojson,
                String province,
                String addressText
        ) {
            this(displayName, contactPhone, dateOfBirth, licenseNo, licenseClass,
                    licenseIssuedDate, licenseExpiryDate, licenseStorageKey, issuingAuthority,
                    baseLat, baseLng, serviceRadiusKm, serviceAreaGeojson, province, addressText,
                    null, null, null, null);
        }

        public SubmitFlightProfileRequest(
                String displayName,
                String contactPhone,
                LocalDate dateOfBirth,
                String licenseNo,
                LicenseClass licenseClass,
                LocalDate licenseIssuedDate,
                LocalDate licenseExpiryDate,
                String licenseStorageKey,
                String issuingAuthority,
                Double baseLat,
                Double baseLng,
                BigDecimal serviceRadiusKm,
                String serviceAreaGeojson,
                String province,
                String addressText,
                String flightPermitNo,
                LocalDate flightPermitExpiryDate,
                String flightPermitStorageKey
        ) {
            this(displayName, contactPhone, dateOfBirth, licenseNo, licenseClass,
                    licenseIssuedDate, licenseExpiryDate, licenseStorageKey, issuingAuthority,
                    baseLat, baseLng, serviceRadiusKm, serviceAreaGeojson, province, addressText,
                    flightPermitNo, flightPermitExpiryDate, flightPermitStorageKey, null);
        }
    }

    public record CropCapabilityInput(
            @NotNull DroneCropType cropType,
            @NotNull @DecimalMin(value = "0.1") @DecimalMax(value = "9999.99") BigDecimal swathWidthM,
            @NotNull @DecimalMin(value = "0.1") @DecimalMax(value = "999999.99") BigDecimal productivityHaPerHour
    ) { }

    public record CropCapabilityResponse(
            DroneCropType cropType,
            BigDecimal swathWidthM,
            BigDecimal productivityHaPerHour,
            BigDecimal hoursPerHa,
            String state,
            String reviewNote
    ) {
        public CropCapabilityResponse(
                DroneCropType cropType,
                BigDecimal swathWidthM,
                BigDecimal productivityHaPerHour,
                String state,
                String reviewNote
        ) {
            this(cropType, swathWidthM, productivityHaPerHour, null, state, reviewNote);
        }
    }

    public record PendingRegistrationResponse(
            String registrationNo,
            LocalDate registrationExpiryDate,
            String registrationDocKey,
            String state,
            String reviewNote
    ) { }

    public record DroneEligibilityResponse(
            boolean eligible,
            String code,
            String message,
            String reason
    ) { }

    public record SubmitDroneRequest(
            @NotBlank @Size(max = 60) String brand,
            @NotBlank @Size(max = 100) String modelName,
            @NotBlank @Size(max = 80) String serialNumber,
            @NotBlank @Size(max = 60) String registrationNo,
            @NotNull LocalDate registrationExpiryDate,
            @NotBlank @Size(max = 500) String registrationDocKey,
            @Size(max = 60) String nickname,
            @NotNull @DecimalMin(value = "0.01") @DecimalMax(value = "9999.99") BigDecimal maxTakeoffWeightKg,
            @NotNull @DecimalMin(value = "0.1") @DecimalMax(value = "999999.99") BigDecimal tankCapacityL,
            @NotNull @DecimalMin(value = "0.1") @DecimalMax(value = "9999.99") BigDecimal swathWidthM,
            @NotNull @DecimalMin(value = "0.1") @DecimalMax(value = "999999.99") BigDecimal productivityHaPerHour,
            @NotBlank @Size(max = 2000) String imageUrl,
            @Valid List<CropCapabilityInput> crops,
            List<DroneCropType> cropTypes
    ) {
        public SubmitDroneRequest(
                String brand,
                String modelName,
                String serialNumber,
                String registrationNo,
                LocalDate registrationExpiryDate,
                String registrationDocKey,
                String nickname,
                BigDecimal maxTakeoffWeightKg,
                BigDecimal tankCapacityL,
                BigDecimal swathWidthM,
                BigDecimal productivityHaPerHour,
                String imageUrl
        ) {
            this(brand, modelName, serialNumber, registrationNo, registrationExpiryDate,
                    registrationDocKey, nickname, maxTakeoffWeightKg, tankCapacityL,
                    swathWidthM, productivityHaPerHour, imageUrl, null, List.of(DroneCropType.RICE));
        }

        public SubmitDroneRequest(
                String brand,
                String modelName,
                String serialNumber,
                String registrationNo,
                LocalDate registrationExpiryDate,
                String registrationDocKey,
                String nickname,
                BigDecimal maxTakeoffWeightKg,
                BigDecimal tankCapacityL,
                BigDecimal swathWidthM,
                BigDecimal productivityHaPerHour,
                String imageUrl,
                List<CropCapabilityInput> crops
        ) {
            this(brand, modelName, serialNumber, registrationNo, registrationExpiryDate,
                    registrationDocKey, nickname, maxTakeoffWeightKg, tankCapacityL,
                    swathWidthM, productivityHaPerHour, imageUrl, crops, null);
        }
    }

    public record LicenseInfoResponse(
            UUID documentId,
            String documentNo,
            LicenseClass licenseClass,
            String issuingAuthority,
            LocalDate issuedDate,
            LocalDate expiryDate,
            String storageKey,
            DocumentReviewStatus reviewStatus,
            String reviewNote,
            boolean expiringSoon,
            boolean expired,
            long daysUntilExpiry
    ) { }

    public record FlightPermitInfoResponse(
            UUID documentId,
            String documentNo,
            LocalDate expiryDate,
            String storageKey,
            DocumentReviewStatus reviewStatus,
            String reviewNote,
            boolean expiringSoon,
            boolean expired,
            long daysUntilExpiry
    ) { }

    public record DroneResponse(
            UUID id,
            String brand,
            String modelName,
            String serialNumber,
            String registrationNo,
            LocalDate registrationExpiryDate,
            String registrationDocKey,
            String nickname,
            BigDecimal maxTakeoffWeightKg,
            BigDecimal tankCapacityL,
            BigDecimal swathWidthM,
            BigDecimal productivityHaPerHour,
            String imageUrl,
            List<CropCapabilityResponse> crops,
            DroneStatus status,
            VerificationStatus reviewStatus,
            String stateLabel,
            String inactiveReason,
            String reviewNote,
            Instant reviewedAt,
            PendingRegistrationResponse pendingRegistration,
            boolean expiringSoon,
            boolean expired,
            long daysUntilExpiry,
            Instant createdAt,
            Instant updatedAt
    ) { }

    public record PartnerMeResponse(
            boolean registered,
            UUID userId,
            String displayName,
            String contactPhone,
            LocalDate dateOfBirth,
            Double baseLat,
            Double baseLng,
            BigDecimal serviceRadiusKm,
            String serviceAreaGeojson,
            String province,
            String addressText,
            VerificationStatus verificationStatus,
            OperationalStatus operationalStatus,
            String stateLabel,
            String verificationNote,
            Instant verifiedAt,
            boolean eligibleForOrders,
            LicenseInfoResponse license,
            FlightPermitInfoResponse flightPermit,
            /* Giấy mới gửi thay giấy đang dùng: chờ duyệt hoặc vừa bị từ chối; null khi không có. */
            LicenseInfoResponse licenseUpdate,
            FlightPermitInfoResponse flightPermitUpdate,
            List<DroneResponse> drones,
            List<String> expiryWarnings
    ) { }
}
