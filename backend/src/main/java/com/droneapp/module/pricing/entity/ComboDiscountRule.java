package com.droneapp.module.pricing.entity;

import com.droneapp.module.pricing.enums.DiscountType;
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
@Table(name = "combo_discount_rules")
public class ComboDiscountRule {
    @Id
    private UUID id;
    @Column(nullable = false, unique = true, length = 40)
    private String code;
    @Column(nullable = false, length = 150)
    private String name;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Column(name = "min_task_count", nullable = false)
    private short minTaskCount = 2;
    @Column(name = "min_distinct_services", nullable = false)
    private short minDistinctServices = 1;
    @Column(name = "min_total_area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal minTotalAreaHa = BigDecimal.ZERO;
    @Enumerated(EnumType.STRING)
    @Column(name = "discount_type", nullable = false, length = 10)
    private DiscountType discountType;
    @Column(name = "discount_value", nullable = false, precision = 14, scale = 4)
    private BigDecimal discountValue;
    @Column(name = "max_discount_amount", precision = 14, scale = 0)
    private BigDecimal maxDiscountAmount;
    @Column(nullable = false)
    private int priority;
    @Column(name = "is_active", nullable = false)
    private boolean active = true;
    @Column(name = "effective_from", nullable = false)
    private Instant effectiveFrom;
    @Column(name = "effective_to")
    private Instant effectiveTo;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected ComboDiscountRule() { }

    public ComboDiscountRule(String code, String name, DiscountType discountType, BigDecimal discountValue,
                             Instant effectiveFrom, Instant effectiveTo, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.code = code;
        this.name = name;
        this.discountType = discountType;
        this.discountValue = discountValue;
        this.effectiveFrom = effectiveFrom;
        this.effectiveTo = effectiveTo;
        this.createdBy = createdBy;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public short getMinTaskCount() { return minTaskCount; }
    public short getMinDistinctServices() { return minDistinctServices; }
    public BigDecimal getMinTotalAreaHa() { return minTotalAreaHa; }
    public DiscountType getDiscountType() { return discountType; }
    public BigDecimal getDiscountValue() { return discountValue; }
    public BigDecimal getMaxDiscountAmount() { return maxDiscountAmount; }
    public int getPriority() { return priority; }
    public boolean isActive() { return active; }
    public Instant getEffectiveFrom() { return effectiveFrom; }
    public Instant getEffectiveTo() { return effectiveTo; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
