package com.droneapp.module.farm.entity;

import com.droneapp.module.iam.entity.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "garden_photos")
public class GardenPhoto {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "field_id", nullable = false)
    private Field field;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "uploaded_by", nullable = false)
    private User uploadedBy;

    @Column(name = "storage_key", nullable = false, columnDefinition = "TEXT")
    private String storageKey;

    @Column(nullable = false)
    private double lat;

    @Column(nullable = false)
    private double lng;

    @Column(name = "taken_at", nullable = false)
    private Instant takenAt;

    @Column(name = "inside_polygon", nullable = false)
    private boolean insidePolygon;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected GardenPhoto() { }

    public GardenPhoto(Field field, User uploadedBy, String storageKey,
                       double lat, double lng, Instant takenAt, boolean insidePolygon, Instant now) {
        this.id = UUID.randomUUID();
        this.field = field;
        this.uploadedBy = uploadedBy;
        this.storageKey = storageKey;
        this.lat = lat;
        this.lng = lng;
        this.takenAt = takenAt;
        this.insidePolygon = insidePolygon;
        this.createdAt = now;
    }

    public void updateInsidePolygon(boolean insidePolygon) {
        this.insidePolygon = insidePolygon;
    }

    public void softDelete(Instant now) {
        this.deletedAt = now;
    }

    public UUID getId() { return id; }
    public Field getField() { return field; }
    public User getUploadedBy() { return uploadedBy; }
    public String getStorageKey() { return storageKey; }
    public double getLat() { return lat; }
    public double getLng() { return lng; }
    public Instant getTakenAt() { return takenAt; }
    public boolean isInsidePolygon() { return insidePolygon; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
