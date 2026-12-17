package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.FarmingActivityType;
import com.droneapp.module.farm.enums.FarmingLogSource;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "farming_logs")
public class FarmingLog {
    @Id
    private UUID id;
    @Column(name = "field_id", nullable = false)
    private UUID fieldId;
    @Column(name = "crop_season_id")
    private UUID cropSeasonId;
    @Column(name = "activity_date", nullable = false)
    private LocalDate activityDate;
    @Enumerated(EnumType.STRING)
    @Column(name = "activity_type", nullable = false, length = 20)
    private FarmingActivityType activityType;
    @Column(name = "service_id")
    private UUID serviceId;
    @Column(name = "order_task_id", unique = true)
    private UUID orderTaskId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private FarmingLogSource source;
    @Column(name = "performed_by_name", length = 150)
    private String performedByName;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Column(name = "weather_note", length = 255)
    private String weatherNote;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected FarmingLog() { }

    public FarmingLog(UUID fieldId, UUID cropSeasonId, LocalDate activityDate, FarmingActivityType activityType,
                      UUID serviceId, UUID orderTaskId, FarmingLogSource source, String performedByName,
                      String description, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.fieldId = fieldId;
        this.cropSeasonId = cropSeasonId;
        this.activityDate = activityDate;
        this.activityType = activityType;
        this.serviceId = serviceId;
        this.orderTaskId = orderTaskId;
        this.source = source;
        this.performedByName = performedByName;
        this.description = description;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getFieldId() { return fieldId; }
    public UUID getCropSeasonId() { return cropSeasonId; }
    public LocalDate getActivityDate() { return activityDate; }
    public FarmingActivityType getActivityType() { return activityType; }
    public UUID getServiceId() { return serviceId; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public FarmingLogSource getSource() { return source; }
    public String getPerformedByName() { return performedByName; }
    public String getDescription() { return description; }
    public String getWeatherNote() { return weatherNote; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
