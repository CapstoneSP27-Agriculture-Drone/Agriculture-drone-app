package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.DroneModuleStatus;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "drone_modules")
public class DroneModule {
    @Id
    private UUID id;
    @Column(name = "drone_id", nullable = false)
    private UUID droneId;
    @Column(name = "module_type_id", nullable = false)
    private UUID moduleTypeId;
    @Column(name = "serial_number", length = 80)
    private String serialNumber;
    @Column(name = "tank_capacity_l", precision = 6, scale = 1)
    private BigDecimal tankCapacityL;
    @Column(name = "hopper_capacity_kg", precision = 6, scale = 1)
    private BigDecimal hopperCapacityKg;
    @Column(name = "swath_width_m", precision = 5, scale = 2)
    private BigDecimal swathWidthM;
    @Column(name = "flow_rate_l_per_min", precision = 6, scale = 2)
    private BigDecimal flowRateLPerMin;
    @Column(name = "sensor_spec", length = 150)
    private String sensorSpec;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "extra_spec", columnDefinition = "jsonb")
    private String extraSpec;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private DroneModuleStatus status = DroneModuleStatus.ACTIVE;
    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 10)
    private VerificationStatus reviewStatus = VerificationStatus.PENDING;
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

    protected DroneModule() { }

    public DroneModule(UUID droneId, UUID moduleTypeId, Instant now) {
        this.id = UUID.randomUUID();
        this.droneId = droneId;
        this.moduleTypeId = moduleTypeId;
        this.status = DroneModuleStatus.ACTIVE;
        this.reviewStatus = VerificationStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getDroneId() { return droneId; }
    public UUID getModuleTypeId() { return moduleTypeId; }
    public String getSerialNumber() { return serialNumber; }
    public BigDecimal getTankCapacityL() { return tankCapacityL; }
    public BigDecimal getHopperCapacityKg() { return hopperCapacityKg; }
    public BigDecimal getSwathWidthM() { return swathWidthM; }
    public BigDecimal getFlowRateLPerMin() { return flowRateLPerMin; }
    public String getSensorSpec() { return sensorSpec; }
    public String getExtraSpec() { return extraSpec; }
    public DroneModuleStatus getStatus() { return status; }
    public VerificationStatus getReviewStatus() { return reviewStatus; }
    public UUID getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
