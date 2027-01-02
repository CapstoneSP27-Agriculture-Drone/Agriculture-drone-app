package com.droneapp.module.wallet.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.wallet.enums.WalletDirection;
import com.droneapp.module.wallet.enums.WalletTxCategory;
import com.droneapp.module.wallet.enums.WalletType;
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

/** Append-only immutable ledger entry for CUSTOMER, PARTNER, and shared PLATFORM wallets. */
@Entity
@Table(name = "wallet_transactions")
public class WalletTransaction {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    private User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_id")
    private User actor;

    @Enumerated(EnumType.STRING)
    @Column(name = "wallet_type", nullable = false, length = 15)
    private WalletType walletType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private WalletDirection direction;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private WalletTxCategory category;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(name = "balance_before", nullable = false, precision = 14, scale = 0)
    private BigDecimal balanceBefore;

    @Column(name = "balance_after", nullable = false, precision = 14, scale = 0)
    private BigDecimal balanceAfter;

    @Column(name = "ref_type", length = 30)
    private String refType;

    @Column(name = "ref_id")
    private UUID refId;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected WalletTransaction() { }

    public WalletTransaction(User user, User actor, WalletType walletType, WalletDirection direction,
                             WalletTxCategory category, BigDecimal amount, BigDecimal balanceBefore,
                             BigDecimal balanceAfter, String refType, UUID refId, String note, Instant now) {
        this.id = UUID.randomUUID();
        this.user = user;
        this.actor = actor;
        this.walletType = walletType;
        this.direction = direction;
        this.category = category;
        this.amount = amount;
        this.balanceBefore = balanceBefore;
        this.balanceAfter = balanceAfter;
        this.refType = refType;
        this.refId = refId;
        this.note = note;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public User getUser() { return user; }
    public User getActor() { return actor; }
    public WalletType getWalletType() { return walletType; }
    public WalletDirection getDirection() { return direction; }
    public WalletTxCategory getCategory() { return category; }
    public BigDecimal getAmount() { return amount; }
    public BigDecimal getBalanceBefore() { return balanceBefore; }
    public BigDecimal getBalanceAfter() { return balanceAfter; }
    public String getRefType() { return refType; }
    public UUID getRefId() { return refId; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
}
