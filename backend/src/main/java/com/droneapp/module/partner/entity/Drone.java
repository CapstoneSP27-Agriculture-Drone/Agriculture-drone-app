package com.droneapp.module.partner.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "drones")
public class Drone {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Column(nullable = false, length = 60)
    private String brand;

    @Column(name = "model_name", nullable = false, length = 100)
    private String modelName;

    @Column(name = "serial_number", nullable = false, length = 80)
    private String serialNumber;

    @Column(name = "registration_no", length = 60)
    private String registrationNo;

    @Column(name = "registration_expiry_date")
    private LocalDate registrationExpiryDate;

    @Column(name = "registration_doc_key", columnDefinition = "TEXT")
    private String registrationDocKey;

    @Column(name = "registration_expiry_notified_at")
    private Instant registrationExpiryNotifiedAt;

    @Column(length = 60)
    private String nickname;

    @Column(name = "manufacture_year")
    private Short manufactureYear;

    @Column(name = "max_takeoff_weight_kg", precision = 6, scale = 2)
    private BigDecimal maxTakeoffWeightKg;

    @Column(name = "max_payload_kg", precision = 6, scale = 2)
    private BigDecimal maxPayloadKg;

    @Column(name = "tank_capacity_l", precision = 8, scale = 2)
    private BigDecimal tankCapacityL;

    @Column(name = "swath_width_m", precision = 6, scale = 2)
    private BigDecimal swathWidthM;

    @Column(name = "productivity_ha_per_hour", precision = 8, scale = 2)
    private BigDecimal productivityHaPerHour;

    @Column(name = "max_flight_time_min")
    private Short maxFlightTimeMin;

    @Column(name = "battery_count", nullable = false)
    private short batteryCount = 1;

    @Column(name = "insurance_expiry_date")
    private LocalDate insuranceExpiryDate;

    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String modules = "[]";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private DroneStatus status = DroneStatus.ACTIVE;

    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 10)
    private VerificationStatus reviewStatus = VerificationStatus.PENDING;

    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Version
    @Column(nullable = false)
    private Long version;

    protected Drone() { }

    public Drone(PartnerProfile partner, String brand, String modelName, String serialNumber, Instant now) {
        this.id = UUID.randomUUID();
        this.partner = partner;
        this.brand = brand.strip();
        this.modelName = modelName.strip();
        this.serialNumber = serialNumber.strip();
        this.status = DroneStatus.ACTIVE;
        this.reviewStatus = VerificationStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void submitSpecs(String brand, String modelName, String serialNumber, String registrationNo,
                            LocalDate registrationExpiryDate, String registrationDocKey, String nickname,
                            BigDecimal maxTakeoffWeightKg, BigDecimal tankCapacityL, BigDecimal swathWidthM,
                            BigDecimal productivityHaPerHour, String imageUrl, String modulesJson, Instant now) {
        this.brand = brand.strip();
        this.modelName = modelName.strip();
        this.serialNumber = serialNumber.strip();
        this.registrationNo = normalize(registrationNo);
        this.registrationExpiryDate = registrationExpiryDate;
        this.registrationDocKey = normalize(registrationDocKey);
        this.nickname = normalize(nickname);
        this.maxTakeoffWeightKg = maxTakeoffWeightKg;
        this.tankCapacityL = tankCapacityL;
        this.swathWidthM = swathWidthM;
        this.productivityHaPerHour = productivityHaPerHour;
        this.imageUrl = normalize(imageUrl);
        this.modules = modulesJson == null || modulesJson.isBlank() ? "[]" : modulesJson;
        this.status = DroneStatus.ACTIVE;
        this.reviewStatus = VerificationStatus.PENDING;
        this.reviewNote = null;
        this.reviewedBy = null;
        this.reviewedAt = null;
        this.registrationExpiryNotifiedAt = null;
        this.updatedAt = now;
    }

    public void approve(User admin, String note, Instant now) {
        this.reviewStatus = VerificationStatus.APPROVED;
        this.status = DroneStatus.ACTIVE;
        this.reviewNote = normalize(note);
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void reject(User admin, String reason, Instant now) {
        this.reviewStatus = VerificationStatus.REJECTED;
        this.reviewNote = normalize(reason);
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void markRegistrationExpiryNotified(Instant now) {
        this.registrationExpiryNotifiedAt = now;
        this.updatedAt = now;
    }

    public void deactivateDueToExpiry(Instant now) {
        this.status = DroneStatus.INACTIVE;
        this.updatedAt = now;
    }

    public void updateModules(String modulesJson, Instant now) {
        this.modules = modulesJson == null || modulesJson.isBlank() ? "[]" : modulesJson;
        this.updatedAt = now;
    }

    public void updateLightMetadata(String nickname, String imageUrl, String modulesJson, Instant now) {
        this.nickname = normalize(nickname);
        this.imageUrl = normalize(imageUrl);
        if (modulesJson != null && !modulesJson.isBlank()) {
            this.modules = modulesJson;
        }
        this.updatedAt = now;
    }

    public void applyRenewedRegistration(String registrationNo, LocalDate registrationExpiryDate,
                                         String registrationDocKey, String modulesJson, Instant now) {
        this.registrationNo = normalize(registrationNo);
        this.registrationExpiryDate = registrationExpiryDate;
        this.registrationDocKey = normalize(registrationDocKey);
        this.registrationExpiryNotifiedAt = null;
        if (this.reviewStatus == VerificationStatus.APPROVED && this.status == DroneStatus.INACTIVE) {
            this.status = DroneStatus.ACTIVE;
        }
        if (modulesJson != null && !modulesJson.isBlank()) {
            this.modules = modulesJson;
        }
        this.updatedAt = now;
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    public UUID getId() { return id; }
    public PartnerProfile getPartner() { return partner; }
    public String getBrand() { return brand; }
    public String getModelName() { return modelName; }
    public String getSerialNumber() { return serialNumber; }
    public String getRegistrationNo() { return registrationNo; }
    public LocalDate getRegistrationExpiryDate() { return registrationExpiryDate; }
    public String getRegistrationDocKey() { return registrationDocKey; }
    public Instant getRegistrationExpiryNotifiedAt() { return registrationExpiryNotifiedAt; }
    public String getNickname() { return nickname; }
    public Short getManufactureYear() { return manufactureYear; }
    public BigDecimal getMaxTakeoffWeightKg() { return maxTakeoffWeightKg; }
    public BigDecimal getMaxPayloadKg() { return maxPayloadKg; }
    public BigDecimal getTankCapacityL() { return tankCapacityL; }
    public BigDecimal getSwathWidthM() { return swathWidthM; }
    public BigDecimal getProductivityHaPerHour() { return productivityHaPerHour; }
    public Short getMaxFlightTimeMin() { return maxFlightTimeMin; }
    public short getBatteryCount() { return batteryCount; }
    public LocalDate getInsuranceExpiryDate() { return insuranceExpiryDate; }
    public String getImageUrl() { return imageUrl; }
    public String getModules() { return modules; }
    public DroneStatus getStatus() { return status; }
    public VerificationStatus getReviewStatus() { return reviewStatus; }
    public String getReviewNote() { return reviewNote; }
    public User getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public Long getVersion() { return version; }
}
