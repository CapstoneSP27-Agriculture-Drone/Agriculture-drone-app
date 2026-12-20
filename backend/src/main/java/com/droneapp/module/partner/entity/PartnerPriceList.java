package com.droneapp.module.partner.entity;

import com.droneapp.module.catalog.entity.ServiceCatalog;
import com.droneapp.module.catalog.enums.ServicePricingUnit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "partner_price_lists")
public class PartnerPriceList {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "service_id", nullable = false)
    private ServiceCatalog service;

    @Enumerated(EnumType.STRING)
    @Column(name = "pricing_unit", nullable = false, length = 20)
    private ServicePricingUnit pricingUnit;

    @Column(name = "unit_price", precision = 14, scale = 0)
    private BigDecimal unitPrice;

    @Column(name = "percent_rate", precision = 5, scale = 4)
    private BigDecimal percentRate;

    @Column(name = "min_charge_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal minChargeAmount = BigDecimal.ZERO;

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    @Column(name = "effective_from", nullable = false)
    private Instant effectiveFrom;

    @Column(name = "effective_to")
    private Instant effectiveTo;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected PartnerPriceList() { }

    public PartnerPriceList(PartnerProfile partner, ServiceCatalog service, ServicePricingUnit pricingUnit,
                            BigDecimal unitPrice, BigDecimal percentRate, BigDecimal minChargeAmount,
                            Instant effectiveFrom, Instant effectiveTo, Instant now) {
        this.id = UUID.randomUUID();
        this.partner = partner;
        this.service = service;
        this.pricingUnit = pricingUnit;
        this.unitPrice = unitPrice;
        this.percentRate = percentRate;
        this.minChargeAmount = minChargeAmount == null ? BigDecimal.ZERO : minChargeAmount;
        this.active = true;
        this.effectiveFrom = effectiveFrom;
        this.effectiveTo = effectiveTo;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public PartnerProfile getPartner() { return partner; }
    public ServiceCatalog getService() { return service; }
    public ServicePricingUnit getPricingUnit() { return pricingUnit; }
    public BigDecimal getUnitPrice() { return unitPrice; }
    public BigDecimal getPercentRate() { return percentRate; }
    public BigDecimal getMinChargeAmount() { return minChargeAmount; }
    public boolean isActive() { return active; }
    public Instant getEffectiveFrom() { return effectiveFrom; }
    public Instant getEffectiveTo() { return effectiveTo; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
