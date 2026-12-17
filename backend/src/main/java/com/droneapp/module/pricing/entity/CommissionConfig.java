package com.droneapp.module.pricing.entity;

import com.droneapp.module.pricing.enums.CommissionBase;
import com.droneapp.module.pricing.enums.CommissionScopeType;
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
@Table(name = "commission_configs")
public class CommissionConfig {
    @Id
    private UUID id;
    @Enumerated(EnumType.STRING)
    @Column(name = "scope_type", nullable = false, length = 15)
    private CommissionScopeType scopeType;
    @Column(name = "scope_value", length = 50)
    private String scopeValue;
    @Column(name = "commission_rate", nullable = false, precision = 5, scale = 4)
    private BigDecimal commissionRate;
    @Enumerated(EnumType.STRING)
    @Column(name = "commission_base", nullable = false, length = 15)
    private CommissionBase commissionBase = CommissionBase.ORDER_TOTAL;
    @Column(name = "effective_from", nullable = false)
    private Instant effectiveFrom;
    @Column(name = "effective_to")
    private Instant effectiveTo;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected CommissionConfig() { }

    public CommissionConfig(CommissionScopeType scopeType, String scopeValue, BigDecimal commissionRate,
                            CommissionBase commissionBase, Instant effectiveFrom, Instant effectiveTo,
                            UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.scopeType = scopeType;
        this.scopeValue = scopeValue;
        this.commissionRate = commissionRate;
        this.commissionBase = commissionBase;
        this.effectiveFrom = effectiveFrom;
        this.effectiveTo = effectiveTo;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public CommissionScopeType getScopeType() { return scopeType; }
    public String getScopeValue() { return scopeValue; }
    public BigDecimal getCommissionRate() { return commissionRate; }
    public CommissionBase getCommissionBase() { return commissionBase; }
    public Instant getEffectiveFrom() { return effectiveFrom; }
    public Instant getEffectiveTo() { return effectiveTo; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
}
