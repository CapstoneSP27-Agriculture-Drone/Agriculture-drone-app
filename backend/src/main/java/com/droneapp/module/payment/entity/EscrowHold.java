package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.EscrowStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "escrow_holds")
public class EscrowHold {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false, unique = true)
    private UUID orderId;
    @Column(name = "contract_id", nullable = false)
    private UUID contractId;
    @Column(name = "payment_id", unique = true)
    private UUID paymentId;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "total_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalAmount;
    @Column(name = "commission_config_id", nullable = false)
    private UUID commissionConfigId;
    @Column(name = "commission_rate", nullable = false, precision = 5, scale = 4)
    private BigDecimal commissionRate;
    @Column(name = "commission_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal commissionAmount = BigDecimal.ZERO;
    @Column(name = "partner_payout_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal partnerPayoutAmount = BigDecimal.ZERO;
    @Column(name = "refunded_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal refundedAmount = BigDecimal.ZERO;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EscrowStatus status = EscrowStatus.PENDING_DEPOSIT;
    @Column(name = "held_at")
    private Instant heldAt;
    @Column(name = "auto_release_at")
    private Instant autoReleaseAt;
    @Column(name = "released_at")
    private Instant releasedAt;
    @Column(name = "refunded_at")
    private Instant refundedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    @Column(nullable = false)
    private long version;

    protected EscrowHold() { }

    public EscrowHold(UUID orderId, UUID contractId, UUID partnerId, BigDecimal totalAmount,
                      UUID commissionConfigId, BigDecimal commissionRate, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.contractId = contractId;
        this.partnerId = partnerId;
        this.totalAmount = totalAmount;
        this.commissionConfigId = commissionConfigId;
        this.commissionRate = commissionRate;
        this.status = EscrowStatus.PENDING_DEPOSIT;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getContractId() { return contractId; }
    public UUID getPaymentId() { return paymentId; }
    public UUID getPartnerId() { return partnerId; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public UUID getCommissionConfigId() { return commissionConfigId; }
    public BigDecimal getCommissionRate() { return commissionRate; }
    public BigDecimal getCommissionAmount() { return commissionAmount; }
    public BigDecimal getPartnerPayoutAmount() { return partnerPayoutAmount; }
    public BigDecimal getRefundedAmount() { return refundedAmount; }
    public EscrowStatus getStatus() { return status; }
    public Instant getHeldAt() { return heldAt; }
    public Instant getAutoReleaseAt() { return autoReleaseAt; }
    public Instant getReleasedAt() { return releasedAt; }
    public Instant getRefundedAt() { return refundedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public long getVersion() { return version; }
}
