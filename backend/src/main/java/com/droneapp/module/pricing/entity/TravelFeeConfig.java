package com.droneapp.module.pricing.entity;

import com.droneapp.module.pricing.enums.ConfigScopeType;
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
@Table(name = "travel_fee_configs")
public class TravelFeeConfig {
    @Id
    private UUID id;
    @Enumerated(EnumType.STRING)
    @Column(name = "scope_type", nullable = false, length = 10)
    private ConfigScopeType scopeType;
    @Column(name = "scope_value", length = 10)
    private String scopeValue;
    @Column(name = "base_fee", nullable = false, precision = 14, scale = 0)
    private BigDecimal baseFee = BigDecimal.ZERO;
    @Column(name = "per_km_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal perKmAmount;
    @Column(name = "free_km", nullable = false, precision = 8, scale = 1)
    private BigDecimal freeKm = BigDecimal.ZERO;
    @Column(name = "max_fee", precision = 14, scale = 0)
    private BigDecimal maxFee;
    @Column(name = "effective_from", nullable = false)
    private Instant effectiveFrom;
    @Column(name = "effective_to")
    private Instant effectiveTo;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected TravelFeeConfig() { }

    public TravelFeeConfig(ConfigScopeType scopeType, String scopeValue, BigDecimal baseFee, BigDecimal perKmAmount,
                           BigDecimal freeKm, BigDecimal maxFee, Instant effectiveFrom, Instant effectiveTo,
                           UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.scopeType = scopeType;
        this.scopeValue = scopeValue;
        this.baseFee = baseFee == null ? BigDecimal.ZERO : baseFee;
        this.perKmAmount = perKmAmount;
        this.freeKm = freeKm == null ? BigDecimal.ZERO : freeKm;
        this.maxFee = maxFee;
        this.effectiveFrom = effectiveFrom;
        this.effectiveTo = effectiveTo;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public ConfigScopeType getScopeType() { return scopeType; }
    public String getScopeValue() { return scopeValue; }
    public BigDecimal getBaseFee() { return baseFee; }
    public BigDecimal getPerKmAmount() { return perKmAmount; }
    public BigDecimal getFreeKm() { return freeKm; }
    public BigDecimal getMaxFee() { return maxFee; }
    public Instant getEffectiveFrom() { return effectiveFrom; }
    public Instant getEffectiveTo() { return effectiveTo; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
}
