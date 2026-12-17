package com.droneapp.module.farm.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@Entity
@Table(name = "crop_growth_stages")
public class CropGrowthStage {
    @Id
    private UUID id;
    @Column(name = "crop_type_id", nullable = false)
    private UUID cropTypeId;
    @Column(nullable = false, length = 40)
    private String code;
    @Column(nullable = false, length = 100)
    private String name;
    @Column(name = "stage_order", nullable = false)
    private short stageOrder;
    @Column(name = "day_from", nullable = false)
    private int dayFrom;
    @Column(name = "day_to", nullable = false)
    private int dayTo;
    @Column(columnDefinition = "TEXT")
    private String description;

    protected CropGrowthStage() { }

    public CropGrowthStage(UUID cropTypeId, String code, String name, short stageOrder, int dayFrom, int dayTo,
                           String description) {
        this.id = UUID.randomUUID();
        this.cropTypeId = cropTypeId;
        this.code = code;
        this.name = name;
        this.stageOrder = stageOrder;
        this.dayFrom = dayFrom;
        this.dayTo = dayTo;
        this.description = description;
    }

    public UUID getId() { return id; }
    public UUID getCropTypeId() { return cropTypeId; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public short getStageOrder() { return stageOrder; }
    public int getDayFrom() { return dayFrom; }
    public int getDayTo() { return dayTo; }
    public String getDescription() { return description; }
}
