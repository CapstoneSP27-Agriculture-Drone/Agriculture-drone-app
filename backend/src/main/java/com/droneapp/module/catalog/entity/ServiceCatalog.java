package com.droneapp.module.catalog.entity;

import com.droneapp.module.catalog.enums.ServicePricingUnit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** services — Level 2 sub-services in the 3-level drone service catalogue. */
@Entity
@Table(name = "services")
public class ServiceCatalog {
    @Id
    private UUID id;
    @Column(name = "hardware_group_id", nullable = false)
    private UUID hardwareGroupId;
    @Column(name = "required_module_type_id")
    private UUID requiredModuleTypeId;
    @Column(nullable = false, unique = true, length = 40)
    private String code;
    @Column(nullable = false, length = 120)
    private String name;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Enumerated(EnumType.STRING)
    @Column(name = "pricing_unit", nullable = false, length = 10)
    private ServicePricingUnit pricingUnit = ServicePricingUnit.PER_HA;
    @Column(name = "reference_price", nullable = false, precision = 14, scale = 0)
    private BigDecimal referencePrice;
    @Column(name = "min_area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal minAreaHa = BigDecimal.ZERO;
    @Column(name = "requires_material", nullable = false)
    private boolean requiresMaterial;
    @Column(name = "max_wind_speed_ms", precision = 4, scale = 1)
    private BigDecimal maxWindSpeedMs;
    @Column(name = "max_rain_probability_pct")
    private Short maxRainProbabilityPct;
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

    protected ServiceCatalog() { }

    public ServiceCatalog(UUID hardwareGroupId, UUID requiredModuleTypeId, String code, String name, String description,
                          ServicePricingUnit pricingUnit, BigDecimal referencePrice, int sortOrder, Instant now) {
        this.id = UUID.randomUUID();
        this.hardwareGroupId = hardwareGroupId;
        this.requiredModuleTypeId = requiredModuleTypeId;
        this.code = code;
        this.name = name;
        this.description = description;
        this.pricingUnit = pricingUnit;
        this.referencePrice = referencePrice;
        this.sortOrder = sortOrder;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getHardwareGroupId() { return hardwareGroupId; }
    public UUID getRequiredModuleTypeId() { return requiredModuleTypeId; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public ServicePricingUnit getPricingUnit() { return pricingUnit; }
    public BigDecimal getReferencePrice() { return referencePrice; }
    public BigDecimal getMinAreaHa() { return minAreaHa; }
    public boolean isRequiresMaterial() { return requiresMaterial; }
    public BigDecimal getMaxWindSpeedMs() { return maxWindSpeedMs; }
    public Short getMaxRainProbabilityPct() { return maxRainProbabilityPct; }
    public boolean isActive() { return active; }
    public int getSortOrder() { return sortOrder; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
