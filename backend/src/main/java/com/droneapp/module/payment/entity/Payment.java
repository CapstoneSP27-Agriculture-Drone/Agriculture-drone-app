package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.PaymentMethod;
import com.droneapp.module.payment.enums.PaymentPurpose;
import com.droneapp.module.payment.enums.PaymentStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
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
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "payer_id", nullable = false)
    private UUID payerId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentPurpose purpose = PaymentPurpose.ESCROW_DEPOSIT;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private PaymentMethod method;
    @Column(nullable = false, length = 20)
    private String provider;
    @Column(name = "provider_transaction_id", length = 100)
    private String providerTransactionId;
    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private PaymentStatus status = PaymentStatus.PENDING;
    @Column(name = "paid_at")
    private Instant paidAt;
    @Column(name = "failure_reason", columnDefinition = "TEXT")
    private String failureReason;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_callback", columnDefinition = "jsonb")
    private String rawCallback;
    @Column(name = "idempotency_key", nullable = false, unique = true, length = 80)
    private String idempotencyKey;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Payment() { }

    public Payment(UUID orderId, UUID payerId, PaymentPurpose purpose, PaymentMethod method, String provider,
                   BigDecimal amount, String idempotencyKey, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.payerId = payerId;
        this.purpose = purpose;
        this.method = method;
        this.provider = provider;
        this.amount = amount;
        this.status = PaymentStatus.PENDING;
        this.idempotencyKey = idempotencyKey;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getPayerId() { return payerId; }
    public PaymentPurpose getPurpose() { return purpose; }
    public PaymentMethod getMethod() { return method; }
    public String getProvider() { return provider; }
    public String getProviderTransactionId() { return providerTransactionId; }
    public BigDecimal getAmount() { return amount; }
    public PaymentStatus getStatus() { return status; }
    public Instant getPaidAt() { return paidAt; }
    public String getFailureReason() { return failureReason; }
    public String getRawCallback() { return rawCallback; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
