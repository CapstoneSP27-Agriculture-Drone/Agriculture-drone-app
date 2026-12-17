package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.CoverageLogSource;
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
@Table(name = "flight_coverage_logs")
public class FlightCoverageLog {
    @Id
    private UUID id;
    @Column(name = "order_task_id", nullable = false)
    private UUID orderTaskId;
    @Column(name = "mission_id")
    private UUID missionId;
    @Column(name = "drone_id")
    private UUID droneId;
    @Column(name = "pilot_user_id")
    private UUID pilotUserId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private CoverageLogSource source;
    @Column(name = "sortie_no", nullable = false)
    private short sortieNo;
    @Column(name = "started_at", nullable = false)
    private Instant startedAt;
    @Column(name = "ended_at", nullable = false)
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

    protected FlightCoverageLog() { }

    public FlightCoverageLog(UUID orderTaskId, UUID missionId, UUID droneId, UUID pilotUserId,
                             CoverageLogSource source, short sortieNo, Instant startedAt, Instant endedAt, Instant now) {
        this.id = UUID.randomUUID();
        this.orderTaskId = orderTaskId;
        this.missionId = missionId;
        this.droneId = droneId;
        this.pilotUserId = pilotUserId;
        this.source = source;
        this.sortieNo = sortieNo;
        this.startedAt = startedAt;
        this.endedAt = endedAt;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getMissionId() { return missionId; }
    public UUID getDroneId() { return droneId; }
    public UUID getPilotUserId() { return pilotUserId; }
    public CoverageLogSource getSource() { return source; }
    public short getSortieNo() { return sortieNo; }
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
}
