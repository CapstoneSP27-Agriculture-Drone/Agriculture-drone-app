package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.farm.enums.FieldStatus;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.enums.IrrigationType;
import com.droneapp.module.farm.enums.SoilType;
import com.droneapp.module.farm.enums.TerrainType;
import com.droneapp.module.iam.entity.User;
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
    @Column(name = "crop_group", nullable = false, length = 30)
    private CropGroup cropGroup = CropGroup.RICE;

    @Column(name = "crop_type", length = 120)
    private String cropType;

    @Column(name = "declared_area_ha", precision = 12, scale = 4)
    private BigDecimal declaredAreaHa;

    @Column(name = "measured_area_ha", precision = 12, scale = 4)
    private BigDecimal measuredAreaHa;

    @Column(name = "perimeter_m", nullable = false)
    private int perimeterM;

    @Column(name = "area_mismatch_ratio", nullable = false, precision = 8, scale = 4)
    private BigDecimal areaMismatchRatio = BigDecimal.ZERO;

    @Column(name = "area_mismatch_flagged", nullable = false)
    private boolean areaMismatchFlagged;

    @Column(name = "difficult_terrain", nullable = false)
    private boolean difficultTerrain;

    @Column(length = 100)
    private String province;

    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;

    @Column(name = "centroid_lat")
    private Double centroidLat;

    @Column(name = "centroid_lng")
    private Double centroidLng;

    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 20)
    private GardenReviewStatus reviewStatus = GardenReviewStatus.DRAFT;

    @Column(name = "rejection_reason", columnDefinition = "TEXT")
    private String rejectionReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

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

    @Version
    @Column(nullable = false)
    private long version;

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
        this.reviewStatus = GardenReviewStatus.DRAFT;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void updateGardenDetails(String name,
                                    CropGroup cropGroup,
                                    String cropType,
                                    BigDecimal declaredAreaHa,
                                    BigDecimal measuredAreaHa,
                                    int perimeterM,
                                    BigDecimal areaMismatchRatio,
                                    boolean areaMismatchFlagged,
                                    boolean difficultTerrain,
                                    String province,
                                    String addressText,
                                    String note,
                                    String boundaryGeojson,
                                    double centroidLat,
                                    double centroidLng,
                                    Instant now) {
        this.name = name;
        this.cropGroup = cropGroup != null ? cropGroup : CropGroup.RICE;
        this.cropType = cropType;
        this.declaredAreaHa = declaredAreaHa;
        this.measuredAreaHa = measuredAreaHa;
        this.perimeterM = Math.max(0, perimeterM);
        this.areaMismatchRatio = areaMismatchRatio != null ? areaMismatchRatio : BigDecimal.ZERO;
        this.areaMismatchFlagged = areaMismatchFlagged;
        this.difficultTerrain = difficultTerrain;
        this.terrainType = difficultTerrain ? TerrainType.SLOPE : TerrainType.FLAT;
        this.province = province;
        this.addressText = addressText;
        this.note = note;
        this.boundaryGeojson = boundaryGeojson;
        this.centroidLat = centroidLat;
        this.centroidLng = centroidLng;
        this.updatedAt = now;
    }

    public void updateObstacles(String obstaclesGeojson) {
        this.obstaclesGeojson = obstaclesGeojson;
    }

    public void markPendingReview(Instant now) {
        this.reviewStatus = GardenReviewStatus.PENDING_REVIEW;
        this.rejectionReason = null;
        this.updatedAt = now;
    }

    public void markDraft(Instant now) {
        this.reviewStatus = GardenReviewStatus.DRAFT;
        this.updatedAt = now;
    }

    public void approve(User admin, Boolean confirmedDifficultTerrain, Instant now) {
        if (confirmedDifficultTerrain != null) {
            this.difficultTerrain = confirmedDifficultTerrain;
            this.terrainType = confirmedDifficultTerrain ? TerrainType.SLOPE : TerrainType.FLAT;
        }
        this.reviewStatus = GardenReviewStatus.APPROVED;
        this.rejectionReason = null;
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void reject(User admin, String reason, Instant now) {
        this.reviewStatus = GardenReviewStatus.REJECTED;
        this.rejectionReason = reason;
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void softDelete(Instant now) {
        this.status = FieldStatus.INACTIVE;
        this.deletedAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public Farm getFarm() { return farm; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getBoundaryGeojson() { return boundaryGeojson; }
    public BigDecimal getAreaM2() { return areaM2; }
    public BigDecimal getAreaHa() { return areaHa; }
    public CropGroup getCropGroup() { return cropGroup; }
    public String getCropType() { return cropType; }
    public BigDecimal getDeclaredAreaHa() { return declaredAreaHa; }
    public BigDecimal getMeasuredAreaHa() { return measuredAreaHa != null ? measuredAreaHa : areaHa; }
    public int getPerimeterM() { return perimeterM; }
    public BigDecimal getAreaMismatchRatio() { return areaMismatchRatio; }
    public boolean isAreaMismatchFlagged() { return areaMismatchFlagged; }
    public boolean isDifficultTerrain() { return difficultTerrain; }
    public String getProvince() { return province; }
    public String getAddressText() { return addressText; }
    public Double getCentroidLat() { return centroidLat; }
    public Double getCentroidLng() { return centroidLng; }
    public GardenReviewStatus getReviewStatus() { return reviewStatus; }
    public String getRejectionReason() { return rejectionReason; }
    public User getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public SoilType getSoilType() { return soilType; }
    public IrrigationType getIrrigationType() { return irrigationType; }
    public TerrainType getTerrainType() { return terrainType; }
    public String getObstaclesGeojson() { return obstaclesGeojson; }
    public String getNote() { return note; }
    public FieldStatus getStatus() { return status; }
    public long getVersion() { return version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
