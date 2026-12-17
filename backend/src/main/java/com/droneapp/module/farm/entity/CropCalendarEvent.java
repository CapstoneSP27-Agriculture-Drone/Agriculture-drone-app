package com.droneapp.module.farm.entity;

import com.droneapp.module.farm.enums.CalendarEventStatus;
import com.droneapp.module.farm.enums.CalendarSource;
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
@Table(name = "crop_calendar_events")
public class CropCalendarEvent {
    @Id
    private UUID id;
    @Column(name = "crop_season_id", nullable = false)
    private UUID cropSeasonId;
    @Column(name = "template_id")
    private UUID templateId;
    @Column(name = "growth_stage_id")
    private UUID growthStageId;
    @Column(name = "service_id")
    private UUID serviceId;
    @Column(name = "order_task_id")
    private UUID orderTaskId;
    @Column(nullable = false, length = 200)
    private String title;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Column(name = "planned_date", nullable = false)
    private LocalDate plannedDate;
    @Column(name = "reminder_days_before", nullable = false)
    private short reminderDaysBefore = 2;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private CalendarSource source = CalendarSource.MANUAL;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private CalendarEventStatus status = CalendarEventStatus.PLANNED;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected CropCalendarEvent() { }

    public CropCalendarEvent(UUID cropSeasonId, UUID templateId, UUID growthStageId, UUID serviceId,
                             String title, String description, LocalDate plannedDate, CalendarSource source,
                             Instant now) {
        this.id = UUID.randomUUID();
        this.cropSeasonId = cropSeasonId;
        this.templateId = templateId;
        this.growthStageId = growthStageId;
        this.serviceId = serviceId;
        this.title = title;
        this.description = description;
        this.plannedDate = plannedDate;
        this.source = source;
        this.status = CalendarEventStatus.PLANNED;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCropSeasonId() { return cropSeasonId; }
    public UUID getTemplateId() { return templateId; }
    public UUID getGrowthStageId() { return growthStageId; }
    public UUID getServiceId() { return serviceId; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public LocalDate getPlannedDate() { return plannedDate; }
    public short getReminderDaysBefore() { return reminderDaysBefore; }
    public CalendarSource getSource() { return source; }
    public CalendarEventStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
