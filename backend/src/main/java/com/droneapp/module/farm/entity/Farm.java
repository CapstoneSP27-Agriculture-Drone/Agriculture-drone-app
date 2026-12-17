package com.droneapp.module.farm.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "farms")
public class Farm {
    @Id
    private UUID id;
    @Column(name = "farmer_id", nullable = false)
    private UUID farmerId;
    @Column(nullable = false, length = 150)
    private String name;
    @Column(name = "area_code", length = 10)
    private String areaCode;
    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;
    @Column(name = "center_lat")
    private Double centerLat;
    @Column(name = "center_lng")
    private Double centerLng;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Farm() { }

    public Farm(UUID farmerId, String name, String areaCode, String addressText, Double centerLat, Double centerLng,
                String description, Instant now) {
        this.id = UUID.randomUUID();
        this.farmerId = farmerId;
        this.name = name;
        this.areaCode = areaCode;
        this.addressText = addressText;
        this.centerLat = centerLat;
        this.centerLng = centerLng;
        this.description = description;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getFarmerId() { return farmerId; }
    public String getName() { return name; }
    public String getAreaCode() { return areaCode; }
    public String getAddressText() { return addressText; }
    public Double getCenterLat() { return centerLat; }
    public Double getCenterLng() { return centerLng; }
    public String getDescription() { return description; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
