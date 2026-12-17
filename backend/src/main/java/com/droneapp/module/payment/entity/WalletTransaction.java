package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.WalletDirection;
import com.droneapp.module.payment.enums.WalletTxnType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "wallet_transactions")
public class WalletTransaction {
    @Id
    private UUID id;
    @Column(name = "wallet_id", nullable = false)
    private UUID walletId;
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
    @Column(name = "escrow_transaction_id")
    private UUID escrowTransactionId;
    @Column(name = "withdrawal_request_id")
    private UUID withdrawalRequestId;
    @Column(length = 255)
    private String description;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "idempotency_key", nullable = false, unique = true, length = 80)
    private String idempotencyKey;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected WalletTransaction() { }

    public WalletTransaction(UUID walletId, WalletTxnType txnType, WalletDirection direction, BigDecimal amount,
                             BigDecimal balanceBefore, UUID escrowTransactionId, UUID withdrawalRequestId,
                             String description, UUID createdBy, String idempotencyKey, Instant now) {
        this.id = UUID.randomUUID();
        this.walletId = walletId;
        this.txnType = txnType;
        this.direction = direction;
        this.amount = amount;
        this.balanceBefore = balanceBefore;
        this.balanceAfter = direction == WalletDirection.CREDIT
                ? balanceBefore.add(amount)
                : balanceBefore.subtract(amount);
        this.escrowTransactionId = escrowTransactionId;
        this.withdrawalRequestId = withdrawalRequestId;
        this.description = description;
        this.createdBy = createdBy;
        this.idempotencyKey = idempotencyKey;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getWalletId() { return walletId; }
    public WalletTxnType getTxnType() { return txnType; }
    public WalletDirection getDirection() { return direction; }
    public BigDecimal getAmount() { return amount; }
    public BigDecimal getBalanceBefore() { return balanceBefore; }
    public BigDecimal getBalanceAfter() { return balanceAfter; }
    public UUID getEscrowTransactionId() { return escrowTransactionId; }
    public UUID getWithdrawalRequestId() { return withdrawalRequestId; }
    public String getDescription() { return description; }
    public UUID getCreatedBy() { return createdBy; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public Instant getCreatedAt() { return createdAt; }
}
