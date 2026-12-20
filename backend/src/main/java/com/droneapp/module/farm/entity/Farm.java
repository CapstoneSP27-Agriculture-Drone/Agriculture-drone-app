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
@Table(name = "farms")
public class Farm {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farmer_id", nullable = false)
    private User farmer;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(length = 100)
    private String province;

    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Farm() { }

    public Farm(User farmer, String name, String province, String addressText, String description, Instant now) {
        this.id = UUID.randomUUID();
        this.farmer = farmer;
        this.name = name;
        this.province = province;
        this.addressText = addressText;
        this.description = description;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public User getFarmer() { return farmer; }
    public String getName() { return name; }
    public String getProvince() { return province; }
    public String getAddressText() { return addressText; }
    public String getDescription() { return description; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
