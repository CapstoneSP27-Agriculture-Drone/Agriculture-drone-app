package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.CropSeasonStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "crop_seasons")
public class CropSeason {
    @Id
    private UUID id;
    @Column(name = "field_id", nullable = false)
    private UUID fieldId;
    @Column(name = "crop_type_id", nullable = false)
    private UUID cropTypeId;
    @Column(length = 100)
    private String variety;
    @Column(name = "season_name", length = 60)
    private String seasonName;
    @Column(name = "sowing_date", nullable = false)
    private LocalDate sowingDate;
    @Column(name = "expected_harvest_date")
    private LocalDate expectedHarvestDate;
    @Column(name = "actual_harvest_date")
    private LocalDate actualHarvestDate;
    @Column(name = "expected_yield_ton", precision = 10, scale = 2)
    private BigDecimal expectedYieldTon;
    @Column(name = "actual_yield_ton", precision = 10, scale = 2)
    private BigDecimal actualYieldTon;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private CropSeasonStatus status = CropSeasonStatus.PLANNED;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected CropSeason() { }

    public CropSeason(UUID fieldId, UUID cropTypeId, String variety, String seasonName, LocalDate sowingDate,
                      LocalDate expectedHarvestDate, Instant now) {
        this.id = UUID.randomUUID();
        this.fieldId = fieldId;
        this.cropTypeId = cropTypeId;
        this.variety = variety;
        this.seasonName = seasonName;
        this.sowingDate = sowingDate;
        this.expectedHarvestDate = expectedHarvestDate;
        this.status = CropSeasonStatus.PLANNED;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getFieldId() { return fieldId; }
    public UUID getCropTypeId() { return cropTypeId; }
    public String getVariety() { return variety; }
    public String getSeasonName() { return seasonName; }
    public LocalDate getSowingDate() { return sowingDate; }
    public LocalDate getExpectedHarvestDate() { return expectedHarvestDate; }
    public LocalDate getActualHarvestDate() { return actualHarvestDate; }
    public BigDecimal getExpectedYieldTon() { return expectedYieldTon; }
    public BigDecimal getActualYieldTon() { return actualYieldTon; }
    public CropSeasonStatus getStatus() { return status; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
