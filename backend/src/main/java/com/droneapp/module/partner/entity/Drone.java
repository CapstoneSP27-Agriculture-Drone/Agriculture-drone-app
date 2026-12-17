package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "drones")
public class Drone {
    @Id
    private UUID id;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(nullable = false, length = 60)
    private String brand;
    @Column(name = "model_name", nullable = false, length = 100)
    private String modelName;
    @Column(name = "serial_number", nullable = false, length = 80)
    private String serialNumber;
    @Column(name = "registration_no", length = 60)
    private String registrationNo;
    @Column(length = 60)
    private String nickname;
    @Column(name = "manufacture_year")
    private Short manufactureYear;
    @Column(name = "max_takeoff_weight_kg", precision = 6, scale = 2)
    private BigDecimal maxTakeoffWeightKg;
    @Column(name = "max_payload_kg", precision = 6, scale = 2)
    private BigDecimal maxPayloadKg;
    @Column(name = "max_flight_time_min")
    private Short maxFlightTimeMin;
    @Column(name = "battery_count", nullable = false)
    private short batteryCount = 1;
    @Column(name = "insurance_expiry_date")
    private LocalDate insuranceExpiryDate;
    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private DroneStatus status = DroneStatus.ACTIVE;
    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 10)
    private VerificationStatus reviewStatus = VerificationStatus.PENDING;
    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;
    @Column(name = "reviewed_by")
    private UUID reviewedBy;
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
    private long version;

    protected Drone() { }

    public Drone(UUID partnerId, String brand, String modelName, String serialNumber, Instant now) {
        this.id = UUID.randomUUID();
        this.partnerId = partnerId;
        this.brand = brand;
        this.modelName = modelName;
        this.serialNumber = serialNumber;
        this.status = DroneStatus.ACTIVE;
        this.reviewStatus = VerificationStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPartnerId() { return partnerId; }
    public String getBrand() { return brand; }
    public String getModelName() { return modelName; }
    public String getSerialNumber() { return serialNumber; }
    public String getRegistrationNo() { return registrationNo; }
    public String getNickname() { return nickname; }
    public Short getManufactureYear() { return manufactureYear; }
    public BigDecimal getMaxTakeoffWeightKg() { return maxTakeoffWeightKg; }
    public BigDecimal getMaxPayloadKg() { return maxPayloadKg; }
    public Short getMaxFlightTimeMin() { return maxFlightTimeMin; }
    public short getBatteryCount() { return batteryCount; }
    public LocalDate getInsuranceExpiryDate() { return insuranceExpiryDate; }
    public String getImageUrl() { return imageUrl; }
    public DroneStatus getStatus() { return status; }
    public VerificationStatus getReviewStatus() { return reviewStatus; }
    public String getReviewNote() { return reviewNote; }
    public UUID getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public long getVersion() { return version; }
}
