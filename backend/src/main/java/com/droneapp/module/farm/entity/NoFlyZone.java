package com.droneapp.module.farm.entity;

import com.droneapp.module.iam.entity.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "no_fly_zones")
public class NoFlyZone {
    @Id
    private UUID id;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "geometry_geojson", nullable = false, columnDefinition = "jsonb")
    private String geometryGeojson;

    @Column(name = "valid_from")
    private LocalDate validFrom;

    @Column(name = "valid_to")
    private LocalDate validTo;

    @Column(nullable = false)
    private boolean active = true;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected NoFlyZone() { }

    public NoFlyZone(String name, String description, String geometryGeojson,
                     LocalDate validFrom, LocalDate validTo, User createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.name = name;
        this.description = description;
        this.geometryGeojson = geometryGeojson;
        this.validFrom = validFrom;
        this.validTo = validTo;
        this.active = true;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void update(String name, String description, String geometryGeojson,
                       LocalDate validFrom, LocalDate validTo, Boolean active, Instant now) {
        this.name = name;
        this.description = description;
        this.geometryGeojson = geometryGeojson;
        this.validFrom = validFrom;
        this.validTo = validTo;
        if (active != null) {
            this.active = active;
        }
        this.updatedAt = now;
    }

    public void softDelete(Instant now) {
        this.active = false;
        this.deletedAt = now;
        this.updatedAt = now;
    }

    public boolean isEffectiveOn(LocalDate date) {
        if (!active || deletedAt != null) {
            return false;
        }
        if (validFrom != null && date.isBefore(validFrom)) {
            return false;
        }
        return validTo == null || !date.isAfter(validTo);
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public String getGeometryGeojson() { return geometryGeojson; }
    public LocalDate getValidFrom() { return validFrom; }
    public LocalDate getValidTo() { return validTo; }
    public boolean isActive() { return active; }
    public User getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
