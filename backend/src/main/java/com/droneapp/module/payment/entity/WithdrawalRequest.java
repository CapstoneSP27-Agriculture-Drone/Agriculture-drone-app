package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.WithdrawalStatus;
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
@Table(name = "withdrawal_requests")
public class WithdrawalRequest {
    @Id
    private UUID id;
    @Column(name = "wallet_id", nullable = false)
    private UUID walletId;
    @Column(name = "bank_account_id", nullable = false)
    private UUID bankAccountId;
    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;
    @Column(name = "fee_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal feeAmount = BigDecimal.ZERO;
    @Column(name = "net_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal netAmount;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "bank_snapshot", nullable = false, columnDefinition = "jsonb")
    private String bankSnapshot;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private WithdrawalStatus status = WithdrawalStatus.PENDING;
    @Column(name = "requested_by", nullable = false)
    private UUID requestedBy;
    @Column(name = "reviewed_by")
    private UUID reviewedBy;
    @Column(name = "reviewed_at")
    private Instant reviewedAt;
    @Column(name = "reject_reason", columnDefinition = "TEXT")
    private String rejectReason;
    @Column(name = "payout_reference", length = 100)
    private String payoutReference;
    @Column(name = "paid_at")
    private Instant paidAt;
    @Column(name = "idempotency_key", nullable = false, unique = true, length = 80)
    private String idempotencyKey;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected WithdrawalRequest() { }

    public WithdrawalRequest(UUID walletId, UUID bankAccountId, BigDecimal amount, BigDecimal feeAmount,
                             String bankSnapshot, UUID requestedBy, String idempotencyKey, Instant now) {
        this.id = UUID.randomUUID();
        this.walletId = walletId;
        this.bankAccountId = bankAccountId;
        this.amount = amount;
        this.feeAmount = feeAmount == null ? BigDecimal.ZERO : feeAmount;
        this.netAmount = amount.subtract(this.feeAmount);
        this.bankSnapshot = bankSnapshot;
        this.status = WithdrawalStatus.PENDING;
        this.requestedBy = requestedBy;
        this.idempotencyKey = idempotencyKey;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getWalletId() { return walletId; }
    public UUID getBankAccountId() { return bankAccountId; }
    public BigDecimal getAmount() { return amount; }
    public BigDecimal getFeeAmount() { return feeAmount; }
    public BigDecimal getNetAmount() { return netAmount; }
    public String getBankSnapshot() { return bankSnapshot; }
    public WithdrawalStatus getStatus() { return status; }
    public UUID getRequestedBy() { return requestedBy; }
    public UUID getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public String getRejectReason() { return rejectReason; }
    public String getPayoutReference() { return payoutReference; }
    public Instant getPaidAt() { return paidAt; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
