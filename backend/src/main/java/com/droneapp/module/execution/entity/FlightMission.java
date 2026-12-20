package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.ApplicationRateUnit;
import com.droneapp.module.execution.enums.FlightMissionStatus;
import com.droneapp.module.execution.enums.FlightPattern;
import com.droneapp.module.execution.enums.FlightSource;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.OrderTask;
import com.droneapp.module.partner.entity.Drone;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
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

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "field_id", nullable = false)
    private Field field;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_task_id")
    private OrderTask orderTask;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "drone_id")
    private Drone drone;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by", nullable = false)
    private User createdBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private FlightSource source = FlightSource.SIMULATOR;

    @Column(name = "sortie_no", nullable = false)
    private short sortieNo = 1;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private FlightPattern pattern = FlightPattern.ZIGZAG;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private FlightMissionStatus status = FlightMissionStatus.GENERATED;

    @Column(name = "altitude_m", precision = 5, scale = 2)
    private BigDecimal altitudeM;

    @Column(name = "speed_ms", precision = 5, scale = 2)
    private BigDecimal speedMs;

    @Column(name = "swath_width_m", precision = 5, scale = 2)
    private BigDecimal swathWidthM;

    @Column(name = "line_spacing_m", precision = 5, scale = 2)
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

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String waypoints = "[]";

    @Column(name = "planned_distance_m", precision = 12, scale = 2)
    private BigDecimal plannedDistanceM;

    @Column(name = "estimated_duration_s")
    private Integer estimatedDurationS;

    @Column(name = "pass_count")
    private Integer passCount;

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

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "ended_at")
    private Instant endedAt;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "flown_path_geojson", columnDefinition = "jsonb")
    private String flownPathGeojson;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "covered_area_geojson", columnDefinition = "jsonb")
    private String coveredAreaGeojson;

    @Column(name = "covered_area_m2", precision = 14, scale = 2)
    private BigDecimal coveredAreaM2;

    @Column(name = "coverage_pct", precision = 5, scale = 2)
    private BigDecimal coveragePct;

    @Column(name = "flown_distance_m", precision = 12, scale = 2)
    private BigDecimal flownDistanceM;

    @Column(name = "avg_altitude_m", precision = 5, scale = 2)
    private BigDecimal avgAltitudeM;

    @Column(name = "avg_speed_ms", precision = 5, scale = 2)
    private BigDecimal avgSpeedMs;

    @Column(name = "sprayed_volume_l", precision = 10, scale = 2)
    private BigDecimal sprayedVolumeL;

    @Column(name = "spread_weight_kg", precision = 10, scale = 2)
    private BigDecimal spreadWeightKg;

    @Column(name = "battery_used_pct")
    private Short batteryUsedPct;

    @Column(name = "raw_log_storage_key", columnDefinition = "TEXT")
    private String rawLogStorageKey;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected FlightMission() { }

    public FlightMission(Field field, OrderTask orderTask, Drone drone, User createdBy, FlightSource source,
                         FlightPattern pattern, BigDecimal altitudeM, BigDecimal speedMs, BigDecimal swathWidthM,
                         BigDecimal lineSpacingM, Instant now) {
        this.id = UUID.randomUUID();
        this.field = field;
        this.orderTask = orderTask;
        this.drone = drone;
        this.createdBy = createdBy;
        this.source = source == null ? FlightSource.SIMULATOR : source;
        this.pattern = pattern == null ? FlightPattern.ZIGZAG : pattern;
        this.status = FlightMissionStatus.GENERATED;
        this.altitudeM = altitudeM;
        this.speedMs = speedMs;
        this.swathWidthM = swathWidthM;
        this.lineSpacingM = lineSpacingM;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public Field getField() { return field; }
    public OrderTask getOrderTask() { return orderTask; }
    public Drone getDrone() { return drone; }
    public User getCreatedBy() { return createdBy; }
    public FlightSource getSource() { return source; }
    public short getSortieNo() { return sortieNo; }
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
    public String getWaypoints() { return waypoints; }
    public BigDecimal getPlannedDistanceM() { return plannedDistanceM; }
    public Integer getEstimatedDurationS() { return estimatedDurationS; }
    public Integer getPassCount() { return passCount; }
    public Short getEstimatedRefillCount() { return estimatedRefillCount; }
    public Short getEstimatedBatterySwaps() { return estimatedBatterySwaps; }
    public BigDecimal getPlannedCoverageM2() { return plannedCoverageM2; }
    public String getGeneratorVersion() { return generatorVersion; }
    public Instant getGeneratedAt() { return generatedAt; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getEndedAt() { return endedAt; }
    public String getFlownPathGeojson() { return flownPathGeojson; }
    public String getCoveredAreaGeojson() { return coveredAreaGeojson; }
    public BigDecimal getCoveredAreaM2() { return coveredAreaM2; }
    public BigDecimal getCoveragePct() { return coveragePct; }
    public BigDecimal getFlownDistanceM() { return flownDistanceM; }
    public BigDecimal getAvgAltitudeM() { return avgAltitudeM; }
    public BigDecimal getAvgSpeedMs() { return avgSpeedMs; }
    public BigDecimal getSprayedVolumeL() { return sprayedVolumeL; }
    public BigDecimal getSpreadWeightKg() { return spreadWeightKg; }
    public Short getBatteryUsedPct() { return batteryUsedPct; }
    public String getRawLogStorageKey() { return rawLogStorageKey; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
