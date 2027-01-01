package com.droneapp.module.payment.entity;

import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.payment.enums.PartnerEarningStatus;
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
@Table(name = "partner_earnings")
public class PartnerEarning {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Column(name = "gross_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal grossAmount;

    @Column(name = "commission_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal commissionAmount;

    @Column(name = "net_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal netAmount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private PartnerEarningStatus status = PartnerEarningStatus.HELD;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "released_at")
    private Instant releasedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected PartnerEarning() { }

    public PartnerEarning(ServiceOrder order, PartnerProfile partner, BigDecimal grossAmount,
                          BigDecimal commissionAmount, BigDecimal netAmount,
                          PartnerEarningStatus status, String note, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.partner = partner;
        this.grossAmount = grossAmount;
        this.commissionAmount = commissionAmount;
        this.netAmount = netAmount;
        this.status = status;
        this.note = note;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void release(Instant now) {
        this.status = PartnerEarningStatus.RELEASED;
        this.releasedAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public PartnerProfile getPartner() { return partner; }
    public BigDecimal getGrossAmount() { return grossAmount; }
    public BigDecimal getCommissionAmount() { return commissionAmount; }
    public BigDecimal getNetAmount() { return netAmount; }
    public PartnerEarningStatus getStatus() { return status; }
    public String getNote() { return note; }
    public Instant getReleasedAt() { return releasedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
