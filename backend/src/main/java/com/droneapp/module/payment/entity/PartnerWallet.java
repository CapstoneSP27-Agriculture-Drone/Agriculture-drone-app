package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.WalletStatus;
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
@Table(name = "partner_wallets")
public class PartnerWallet {
    @Id
    private UUID id;
    @Column(name = "partner_id", nullable = false, unique = true)
    private UUID partnerId;
    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal balance = BigDecimal.ZERO;
    @Column(nullable = false, length = 3)
    private String currency = "VND";
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private WalletStatus status = WalletStatus.ACTIVE;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    @Column(nullable = false)
    private long version;

    protected PartnerWallet() { }

    public PartnerWallet(UUID partnerId, Instant now) {
        this.id = UUID.randomUUID();
        this.partnerId = partnerId;
        this.balance = BigDecimal.ZERO;
        this.currency = "VND";
        this.status = WalletStatus.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPartnerId() { return partnerId; }
    public BigDecimal getBalance() { return balance; }
    public String getCurrency() { return currency; }
    public WalletStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public long getVersion() { return version; }
}
