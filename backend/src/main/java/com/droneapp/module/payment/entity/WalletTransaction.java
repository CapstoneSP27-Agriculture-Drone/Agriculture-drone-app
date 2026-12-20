package com.droneapp.module.payment.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.payment.enums.WalletDirection;
import com.droneapp.module.payment.enums.WalletTxnType;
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
@Table(name = "wallet_transactions")
public class WalletTransaction {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Enumerated(EnumType.STRING)
    @Column(name = "txn_type", nullable = false, length = 25)
    private WalletTxnType txnType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 6)
    private WalletDirection direction;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(name = "balance_before", nullable = false, precision = 14, scale = 0)
    private BigDecimal balanceBefore;

    @Column(name = "balance_after", nullable = false, precision = 14, scale = 0)
    private BigDecimal balanceAfter;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "escrow_hold_id")
    private EscrowHold escrowHold;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "withdrawal_request_id")
    private WithdrawalRequest withdrawalRequest;

    @Column(length = 255)
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 80)
    private String idempotencyKey;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected WalletTransaction() { }

    public WalletTransaction(PartnerProfile partner, WalletTxnType txnType, WalletDirection direction, BigDecimal amount,
                             BigDecimal balanceBefore, EscrowHold escrowHold, WithdrawalRequest withdrawalRequest,
                             String description, User createdBy, String idempotencyKey, Instant now) {
        this.id = UUID.randomUUID();
        this.partner = partner;
        this.txnType = txnType;
        this.direction = direction;
        this.amount = amount;
        this.balanceBefore = balanceBefore;
        this.balanceAfter = direction == WalletDirection.CREDIT
                ? balanceBefore.add(amount)
                : balanceBefore.subtract(amount);
        this.escrowHold = escrowHold;
        this.withdrawalRequest = withdrawalRequest;
        this.description = description;
        this.createdBy = createdBy;
        this.idempotencyKey = idempotencyKey;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public PartnerProfile getPartner() { return partner; }
    public WalletTxnType getTxnType() { return txnType; }
    public WalletDirection getDirection() { return direction; }
    public BigDecimal getAmount() { return amount; }
    public BigDecimal getBalanceBefore() { return balanceBefore; }
    public BigDecimal getBalanceAfter() { return balanceAfter; }
    public EscrowHold getEscrowHold() { return escrowHold; }
    public WithdrawalRequest getWithdrawalRequest() { return withdrawalRequest; }
    public String getDescription() { return description; }
    public User getCreatedBy() { return createdBy; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public Instant getCreatedAt() { return createdAt; }
}
