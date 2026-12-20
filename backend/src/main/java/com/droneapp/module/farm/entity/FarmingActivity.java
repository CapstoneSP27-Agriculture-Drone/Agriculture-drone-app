package com.droneapp.module.farm.entity;

import com.droneapp.module.catalog.entity.ServiceCatalog;
import com.droneapp.module.farm.enums.FarmingActivitySource;
import com.droneapp.module.farm.enums.FarmingActivityStatus;
import com.droneapp.module.farm.enums.FarmingActivityType;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.OrderTask;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "farming_activities")
public class FarmingActivity {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "field_id", nullable = false)
    private Field field;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "crop_season_id")
    private CropSeason cropSeason;

    @Column(name = "growth_stage_code", length = 40)
    private String growthStageCode;

    @Enumerated(EnumType.STRING)
    @Column(name = "activity_type", nullable = false, length = 20)
    private FarmingActivityType activityType;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "service_id")
    private ServiceCatalog service;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_task_id", unique = true)
    private OrderTask orderTask;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private FarmingActivitySource source = FarmingActivitySource.MANUAL;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private FarmingActivityStatus status = FarmingActivityStatus.PLANNED;

    @Column(name = "planned_date")
    private LocalDate plannedDate;

    @Column(name = "reminder_days_before", nullable = false)
    private short reminderDaysBefore = 2;

    @Column(name = "activity_date")
    private LocalDate activityDate;

    @Column(name = "performed_by_name", length = 150)
    private String performedByName;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String materials = "[]";

    @Column(name = "weather_note", length = 255)
    private String weatherNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected FarmingActivity() { }

    public FarmingActivity(Field field, CropSeason cropSeason, FarmingActivityType activityType, String title,
                           FarmingActivitySource source, FarmingActivityStatus status, LocalDate plannedDate,
                           LocalDate activityDate, User createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.field = field;
        this.cropSeason = cropSeason;
        this.activityType = activityType;
        this.title = title;
        this.source = source;
        this.status = status;
        this.plannedDate = plannedDate;
        this.activityDate = activityDate;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public Field getField() { return field; }
    public CropSeason getCropSeason() { return cropSeason; }
    public String getGrowthStageCode() { return growthStageCode; }
    public FarmingActivityType getActivityType() { return activityType; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public ServiceCatalog getService() { return service; }
    public OrderTask getOrderTask() { return orderTask; }
    public FarmingActivitySource getSource() { return source; }
    public FarmingActivityStatus getStatus() { return status; }
    public LocalDate getPlannedDate() { return plannedDate; }
    public short getReminderDaysBefore() { return reminderDaysBefore; }
    public LocalDate getActivityDate() { return activityDate; }
    public String getPerformedByName() { return performedByName; }
    public String getMaterials() { return materials; }
    public String getWeatherNote() { return weatherNote; }
    public User getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
