package com.droneapp.module.catalog.entity;

import com.droneapp.module.catalog.enums.AddonPricingType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "service_addons")
public class ServiceAddon {
    @Id
    private UUID id;
    @Column(nullable = false, unique = true, length = 40)
    private String code;
    @Column(nullable = false, length = 120)
    private String name;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Enumerated(EnumType.STRING)
    @Column(name = "pricing_type", nullable = false, length = 20)
    private AddonPricingType pricingType;
    @Column(name = "reference_amount", precision = 14, scale = 0)
    private BigDecimal referenceAmount;
    @Column(name = "reference_rate", precision = 5, scale = 4)
    private BigDecimal referenceRate;
    @Column(name = "is_active", nullable = false)
    private boolean active = true;
    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected ServiceAddon() { }

    public ServiceAddon(String code, String name, String description, AddonPricingType pricingType,
                        BigDecimal referenceAmount, BigDecimal referenceRate, int sortOrder, Instant now) {
        this.id = UUID.randomUUID();
        this.code = code;
        this.name = name;
        this.description = description;
        this.pricingType = pricingType;
        this.referenceAmount = referenceAmount;
        this.referenceRate = referenceRate;
        this.sortOrder = sortOrder;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public AddonPricingType getPricingType() { return pricingType; }
    public BigDecimal getReferenceAmount() { return referenceAmount; }
    public BigDecimal getReferenceRate() { return referenceRate; }
    public boolean isActive() { return active; }
    public int getSortOrder() { return sortOrder; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
