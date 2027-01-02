package com.droneapp.module.wallet.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.wallet.enums.TopupStatus;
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

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "wallet_topups")
public class WalletTopup {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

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
    private TopupStatus status = TopupStatus.PENDING;

    @Column(name = "webhook_payload_hash", unique = true, length = 64)
    private String webhookPayloadHash;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private Long version = 0L;

    protected WalletTopup() { }

    public WalletTopup(User user, BigDecimal amount, String provider, String gatewayRef,
                       String checkoutUrl, Instant now) {
        this.id = UUID.randomUUID();
        this.user = user;
        this.amount = amount;
        this.provider = provider;
        this.gatewayRef = gatewayRef;
        this.checkoutUrl = checkoutUrl;
        this.status = TopupStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void markPaid(String gatewayRef, String webhookPayloadHash, Instant now) {
        this.status = TopupStatus.PAID;
        if (gatewayRef != null && !gatewayRef.isBlank()) {
            this.gatewayRef = gatewayRef;
        }
        this.webhookPayloadHash = webhookPayloadHash;
        this.paidAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public User getUser() { return user; }
    public BigDecimal getAmount() { return amount; }
    public String getProvider() { return provider; }
    public String getGatewayRef() { return gatewayRef; }
    public String getCheckoutUrl() { return checkoutUrl; }
    public TopupStatus getStatus() { return status; }
    public String getWebhookPayloadHash() { return webhookPayloadHash; }
    public Instant getPaidAt() { return paidAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getVersion() { return version; }
}
