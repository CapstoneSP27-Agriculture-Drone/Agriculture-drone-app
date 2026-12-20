package com.droneapp.module.payment.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.payment.enums.EscrowStatus;
import com.droneapp.module.payment.enums.PaymentMethod;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "escrow_holds")
public class EscrowHold {
    @Id
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, unique = true)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contract_id", nullable = false)
    private Contract contract;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "payer_id", nullable = false)
    private User payer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Column(name = "total_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", length = 15)
    private PaymentMethod paymentMethod;

    @Column(name = "payment_provider", length = 20)
    private String paymentProvider;

    @Column(name = "provider_transaction_id", length = 100)
    private String providerTransactionId;

    @Column(name = "payment_idempotency_key", unique = true, length = 80)
    private String paymentIdempotencyKey;

    @Column(name = "payment_failure_reason", columnDefinition = "TEXT")
    private String paymentFailureReason;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_callback", columnDefinition = "jsonb")
    private String rawCallback;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "commission_rate", nullable = false, precision = 5, scale = 4)
    private BigDecimal commissionRate;

    @Column(name = "commission_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal commissionAmount = BigDecimal.ZERO;

    @Column(name = "partner_payout_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal partnerPayoutAmount = BigDecimal.ZERO;

    @Column(name = "refunded_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal refundedAmount = BigDecimal.ZERO;

    @Column(name = "refund_reference", length = 100)
    private String refundReference;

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
    private Long version;

    protected EscrowHold() { }

    public EscrowHold(ServiceOrder order, Contract contract, User payer, PartnerProfile partner,
                      BigDecimal totalAmount, BigDecimal commissionRate, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.contract = contract;
        this.payer = payer;
        this.partner = partner;
        this.totalAmount = totalAmount;
        this.commissionRate = commissionRate;
        this.status = EscrowStatus.PENDING_DEPOSIT;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public Contract getContract() { return contract; }
    public User getPayer() { return payer; }
    public PartnerProfile getPartner() { return partner; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public PaymentMethod getPaymentMethod() { return paymentMethod; }
    public String getPaymentProvider() { return paymentProvider; }
    public String getProviderTransactionId() { return providerTransactionId; }
    public String getPaymentIdempotencyKey() { return paymentIdempotencyKey; }
    public String getPaymentFailureReason() { return paymentFailureReason; }
    public String getRawCallback() { return rawCallback; }
    public Instant getPaidAt() { return paidAt; }
    public BigDecimal getCommissionRate() { return commissionRate; }
    public BigDecimal getCommissionAmount() { return commissionAmount; }
    public BigDecimal getPartnerPayoutAmount() { return partnerPayoutAmount; }
    public BigDecimal getRefundedAmount() { return refundedAmount; }
    public String getRefundReference() { return refundReference; }
    public EscrowStatus getStatus() { return status; }
    public Instant getHeldAt() { return heldAt; }
    public Instant getAutoReleaseAt() { return autoReleaseAt; }
    public Instant getReleasedAt() { return releasedAt; }
    public Instant getRefundedAt() { return refundedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getVersion() { return version; }
}
