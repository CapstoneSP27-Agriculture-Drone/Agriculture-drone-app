package com.droneapp.module.payment.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.payment.enums.PaymentStatus;
import com.droneapp.module.payment.enums.PaymentType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "payments")
public class Payment {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "payer_id", nullable = false)
    private User payer;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private PaymentType type;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(nullable = false, length = 20)
    private String provider;

    @Column(name = "gateway_ref", length = 100)
    private String gatewayRef;

    @Column(name = "checkout_url", columnDefinition = "TEXT")
    private String checkoutUrl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentStatus status = PaymentStatus.PENDING;

    @Column(name = "webhook_payload_hash", unique = true, length = 64)
    private String webhookPayloadHash;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_callback", columnDefinition = "jsonb")
    private String rawCallback;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private Long version;

    protected Payment() { }

    public Payment(ServiceOrder order, User payer, PaymentType type, BigDecimal amount,
                   String provider, PaymentStatus status, String note, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.payer = payer;
        this.type = type;
        this.amount = amount;
        this.provider = provider;
        this.status = status;
        this.note = note;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public static Payment pendingDeposit(ServiceOrder order, User payer, BigDecimal amount,
                                         String provider, Instant now) {
        return new Payment(order, payer, PaymentType.DEPOSIT, amount, provider, PaymentStatus.PENDING, null, now);
    }

    public static Payment completedRefund(ServiceOrder order, User payer, BigDecimal amount,
                                          String provider, String gatewayRef, String note, Instant now) {
        Payment p = new Payment(order, payer, PaymentType.REFUND, amount, provider, PaymentStatus.REFUNDED, note, now);
        p.gatewayRef = gatewayRef;
        p.paidAt = now;
        return p;
    }

    public void attachCheckout(String gatewayRef, String checkoutUrl, Instant now) {
        this.gatewayRef = gatewayRef;
        this.checkoutUrl = checkoutUrl;
        this.updatedAt = now;
    }

    public void markPaid(String gatewayRef, String webhookPayloadHash, String rawCallback, Instant paidAt, Instant now) {
        this.status = PaymentStatus.PAID;
        if (gatewayRef != null && !gatewayRef.isBlank()) {
            this.gatewayRef = gatewayRef;
        }
        this.webhookPayloadHash = webhookPayloadHash;
        this.rawCallback = rawCallback;
        this.paidAt = paidAt;
        this.updatedAt = now;
    }

    public void markFailed(String webhookPayloadHash, String rawCallback, String note, Instant now) {
        this.status = PaymentStatus.FAILED;
        this.webhookPayloadHash = webhookPayloadHash;
        this.rawCallback = rawCallback;
        this.note = note;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public User getPayer() { return payer; }
    public PaymentType getType() { return type; }
    public BigDecimal getAmount() { return amount; }
    public String getProvider() { return provider; }
    public String getGatewayRef() { return gatewayRef; }
    public String getCheckoutUrl() { return checkoutUrl; }
    public PaymentStatus getStatus() { return status; }
    public String getWebhookPayloadHash() { return webhookPayloadHash; }
    public String getRawCallback() { return rawCallback; }
    public String getNote() { return note; }
    public Instant getPaidAt() { return paidAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getVersion() { return version; }
}
