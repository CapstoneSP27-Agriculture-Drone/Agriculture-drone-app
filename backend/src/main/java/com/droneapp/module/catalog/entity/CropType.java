package com.droneapp.module.catalog.entity;

import com.droneapp.module.catalog.enums.CropCategory;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "crop_types")
public class CropType {
    @Id
    private UUID id;

    @Column(nullable = false, unique = true, length = 40)
    private String code;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(name = "scientific_name", length = 150)
    private String scientificName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CropCategory category;

    @Column(name = "typical_duration_days")
    private Integer typicalDurationDays;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "growth_stages", nullable = false, columnDefinition = "jsonb")
    private String growthStages = "[]";

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "calendar_template", nullable = false, columnDefinition = "jsonb")
    private String calendarTemplate = "[]";

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected CropType() { }

    public CropType(String code, String name, String scientificName, CropCategory category,
                    Integer typicalDurationDays, Instant now) {
        this.id = UUID.randomUUID();
        this.code = code;
        this.name = name;
        this.scientificName = scientificName;
        this.category = category;
        this.typicalDurationDays = typicalDurationDays;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getScientificName() { return scientificName; }
    public CropCategory getCategory() { return category; }
    public Integer getTypicalDurationDays() { return typicalDurationDays; }
    public String getGrowthStages() { return growthStages; }
    public String getCalendarTemplate() { return calendarTemplate; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
