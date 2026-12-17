package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.ObstacleType;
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
@Table(name = "field_obstacles")
public class FieldObstacle {
    @Id
    private UUID id;
    @Column(name = "field_id", nullable = false)
    private UUID fieldId;
    @Enumerated(EnumType.STRING)
    @Column(name = "obstacle_type", nullable = false, length = 20)
    private ObstacleType obstacleType;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "geom_geojson", nullable = false, columnDefinition = "jsonb")
    private String geomGeojson;
    @Column(name = "height_m", precision = 6, scale = 2)
    private BigDecimal heightM;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected FieldObstacle() { }

    public FieldObstacle(UUID fieldId, ObstacleType obstacleType, String geomGeojson, BigDecimal heightM,
                         String note, Instant now) {
        this.id = UUID.randomUUID();
        this.fieldId = fieldId;
        this.obstacleType = obstacleType;
        this.geomGeojson = geomGeojson;
        this.heightM = heightM;
        this.note = note;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getFieldId() { return fieldId; }
    public ObstacleType getObstacleType() { return obstacleType; }
    public String getGeomGeojson() { return geomGeojson; }
    public BigDecimal getHeightM() { return heightM; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
}
