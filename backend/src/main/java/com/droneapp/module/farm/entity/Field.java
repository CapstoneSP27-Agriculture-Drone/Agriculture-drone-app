package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.FieldStatus;
import com.droneapp.module.farm.enums.IrrigationType;
import com.droneapp.module.farm.enums.SoilType;
import com.droneapp.module.farm.enums.TerrainType;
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

/** fields — boundary_geojson drives GENERATED PostGIS boundary, centroid, and geodesic area_m2. */
@Entity
@Table(name = "fields")
public class Field {
    @Id
    private UUID id;
    @Column(name = "farm_id", nullable = false)
    private UUID farmId;
    @Column(nullable = false, length = 30)
    private String code;
    @Column(nullable = false, length = 150)
    private String name;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "boundary_geojson", nullable = false, columnDefinition = "jsonb")
    private String boundaryGeojson;
    @Column(name = "area_m2", insertable = false, updatable = false, precision = 14, scale = 2)
    private BigDecimal areaM2;
    @Enumerated(EnumType.STRING)
    @Column(name = "soil_type", length = 20)
    private SoilType soilType;
    @Enumerated(EnumType.STRING)
    @Column(name = "irrigation_type", length = 20)
    private IrrigationType irrigationType;
    @Enumerated(EnumType.STRING)
    @Column(name = "terrain_type", length = 20)
    private TerrainType terrainType;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private FieldStatus status = FieldStatus.ACTIVE;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Field() { }

    public Field(UUID farmId, String code, String name, String boundaryGeojson, Instant now) {
        this.id = UUID.randomUUID();
        this.farmId = farmId;
        this.code = code;
        this.name = name;
        this.boundaryGeojson = boundaryGeojson;
        this.status = FieldStatus.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getFarmId() { return farmId; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getBoundaryGeojson() { return boundaryGeojson; }
    public BigDecimal getAreaM2() { return areaM2; }
    public SoilType getSoilType() { return soilType; }
    public IrrigationType getIrrigationType() { return irrigationType; }
    public TerrainType getTerrainType() { return terrainType; }
    public String getNote() { return note; }
    public FieldStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
