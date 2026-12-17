package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.ApplicationRateUnit;
import com.droneapp.module.execution.enums.FlightMissionStatus;
import com.droneapp.module.execution.enums.FlightPattern;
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
@Table(name = "flight_missions")
public class FlightMission {
    @Id
    private UUID id;
    @Column(name = "field_id", nullable = false)
    private UUID fieldId;
    @Column(name = "order_task_id")
    private UUID orderTaskId;
    @Column(name = "drone_id")
    private UUID droneId;
    @Column(name = "created_by", nullable = false)
    private UUID createdBy;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private FlightPattern pattern = FlightPattern.ZIGZAG;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private FlightMissionStatus status = FlightMissionStatus.GENERATED;
    @Column(name = "altitude_m", nullable = false, precision = 5, scale = 2)
    private BigDecimal altitudeM;
    @Column(name = "speed_ms", nullable = false, precision = 5, scale = 2)
    private BigDecimal speedMs;
    @Column(name = "swath_width_m", nullable = false, precision = 5, scale = 2)
    private BigDecimal swathWidthM;
    @Column(name = "line_spacing_m", nullable = false, precision = 5, scale = 2)
    private BigDecimal lineSpacingM;
    @Column(name = "heading_deg", nullable = false, precision = 5, scale = 2)
    private BigDecimal headingDeg = BigDecimal.ZERO;
    @Column(name = "edge_buffer_m", nullable = false, precision = 5, scale = 2)
    private BigDecimal edgeBufferM = BigDecimal.ZERO;
    @Column(name = "application_rate", precision = 8, scale = 2)
    private BigDecimal applicationRate;
    @Enumerated(EnumType.STRING)
    @Column(name = "application_rate_unit", length = 10)
    private ApplicationRateUnit applicationRateUnit;
    @Column(name = "tank_capacity_snapshot", precision = 6, scale = 1)
    private BigDecimal tankCapacitySnapshot;
    @Column(name = "battery_endurance_min")
    private Short batteryEnduranceMin;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "planned_path_geojson", columnDefinition = "jsonb")
    private String plannedPathGeojson;
    @Column(name = "total_distance_m", precision = 12, scale = 2)
    private BigDecimal totalDistanceM;
    @Column(name = "estimated_duration_s")
    private Integer estimatedDurationS;
    @Column(name = "pass_count")
    private Integer passCount;
    @Column(name = "waypoint_count")
    private Integer waypointCount;
    @Column(name = "estimated_refill_count")
    private Short estimatedRefillCount;
    @Column(name = "estimated_battery_swaps")
    private Short estimatedBatterySwaps;
    @Column(name = "planned_coverage_m2", precision = 14, scale = 2)
    private BigDecimal plannedCoverageM2;
    @Column(name = "generator_version", length = 20)
    private String generatorVersion;
    @Column(name = "generated_at")
    private Instant generatedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected FlightMission() { }

    public FlightMission(UUID fieldId, UUID orderTaskId, UUID droneId, UUID createdBy, FlightPattern pattern,
                         BigDecimal altitudeM, BigDecimal speedMs, BigDecimal swathWidthM, BigDecimal lineSpacingM,
                         Instant now) {
        this.id = UUID.randomUUID();
        this.fieldId = fieldId;
        this.orderTaskId = orderTaskId;
        this.droneId = droneId;
        this.createdBy = createdBy;
        this.pattern = pattern;
        this.status = FlightMissionStatus.GENERATED;
        this.altitudeM = altitudeM;
        this.speedMs = speedMs;
        this.swathWidthM = swathWidthM;
        this.lineSpacingM = lineSpacingM;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getFieldId() { return fieldId; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getDroneId() { return droneId; }
    public UUID getCreatedBy() { return createdBy; }
    public FlightPattern getPattern() { return pattern; }
    public FlightMissionStatus getStatus() { return status; }
    public BigDecimal getAltitudeM() { return altitudeM; }
    public BigDecimal getSpeedMs() { return speedMs; }
    public BigDecimal getSwathWidthM() { return swathWidthM; }
    public BigDecimal getLineSpacingM() { return lineSpacingM; }
    public BigDecimal getHeadingDeg() { return headingDeg; }
    public BigDecimal getEdgeBufferM() { return edgeBufferM; }
    public BigDecimal getApplicationRate() { return applicationRate; }
    public ApplicationRateUnit getApplicationRateUnit() { return applicationRateUnit; }
    public BigDecimal getTankCapacitySnapshot() { return tankCapacitySnapshot; }
    public Short getBatteryEnduranceMin() { return batteryEnduranceMin; }
    public String getPlannedPathGeojson() { return plannedPathGeojson; }
    public BigDecimal getTotalDistanceM() { return totalDistanceM; }
    public Integer getEstimatedDurationS() { return estimatedDurationS; }
    public Integer getPassCount() { return passCount; }
    public Integer getWaypointCount() { return waypointCount; }
    public Short getEstimatedRefillCount() { return estimatedRefillCount; }
    public Short getEstimatedBatterySwaps() { return estimatedBatterySwaps; }
    public BigDecimal getPlannedCoverageM2() { return plannedCoverageM2; }
    public String getGeneratorVersion() { return generatorVersion; }
    public Instant getGeneratedAt() { return generatedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
