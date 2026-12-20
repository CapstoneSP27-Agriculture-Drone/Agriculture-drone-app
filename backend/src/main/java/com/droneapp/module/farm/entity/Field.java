package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.FieldStatus;
import com.droneapp.module.farm.enums.IrrigationType;
import com.droneapp.module.farm.enums.SoilType;
import com.droneapp.module.farm.enums.TerrainType;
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

/** fields — boundary_geojson drives GENERATED PostGIS boundary, centroid, area_m2, and area_ha. */
@Entity
@Table(name = "fields")
public class Field {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farm_id", nullable = false)
    private Farm farm;

    @Column(nullable = false, length = 30)
    private String code;

    @Column(nullable = false, length = 150)
    private String name;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "boundary_geojson", nullable = false, columnDefinition = "jsonb")
    private String boundaryGeojson;

    @Column(name = "area_m2", insertable = false, updatable = false, precision = 14, scale = 2)
    private BigDecimal areaM2;

    @Column(name = "area_ha", insertable = false, updatable = false, precision = 12, scale = 4)
    private BigDecimal areaHa;

    @Enumerated(EnumType.STRING)
    @Column(name = "soil_type", length = 20)
    private SoilType soilType;

    @Enumerated(EnumType.STRING)
    @Column(name = "irrigation_type", length = 20)
    private IrrigationType irrigationType;

    @Enumerated(EnumType.STRING)
    @Column(name = "terrain_type", length = 20)
    private TerrainType terrainType;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "obstacles_geojson", columnDefinition = "jsonb")
    private String obstaclesGeojson;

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

    public Field(Farm farm, String code, String name, String boundaryGeojson, Instant now) {
        this.id = UUID.randomUUID();
        this.farm = farm;
        this.code = code;
        this.name = name;
        this.boundaryGeojson = boundaryGeojson;
        this.status = FieldStatus.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public Farm getFarm() { return farm; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getBoundaryGeojson() { return boundaryGeojson; }
    public BigDecimal getAreaM2() { return areaM2; }
    public BigDecimal getAreaHa() { return areaHa; }
    public SoilType getSoilType() { return soilType; }
    public IrrigationType getIrrigationType() { return irrigationType; }
    public TerrainType getTerrainType() { return terrainType; }
    public String getObstaclesGeojson() { return obstaclesGeojson; }
    public String getNote() { return note; }
    public FieldStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
