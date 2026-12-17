package com.droneapp.module.farm.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "crop_calendar_templates")
public class CropCalendarTemplate {
    @Id
    private UUID id;
    @Column(name = "crop_type_id", nullable = false)
    private UUID cropTypeId;
    @Column(name = "growth_stage_id")
    private UUID growthStageId;
    @Column(name = "service_id")
    private UUID serviceId;
    @Column(name = "day_offset", nullable = false)
    private int dayOffset;
    @Column(nullable = false, length = 200)
    private String title;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Column(name = "is_active", nullable = false)
    private boolean active = true;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected CropCalendarTemplate() { }

    public CropCalendarTemplate(UUID cropTypeId, UUID growthStageId, UUID serviceId, int dayOffset,
                                String title, String description, Instant now) {
        this.id = UUID.randomUUID();
        this.cropTypeId = cropTypeId;
        this.growthStageId = growthStageId;
        this.serviceId = serviceId;
        this.dayOffset = dayOffset;
        this.title = title;
        this.description = description;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCropTypeId() { return cropTypeId; }
    public UUID getGrowthStageId() { return growthStageId; }
    public UUID getServiceId() { return serviceId; }
    public int getDayOffset() { return dayOffset; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
