package com.droneapp.module.wallet.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.wallet.enums.WalletType;
import com.droneapp.module.wallet.enums.WithdrawalStatus;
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
@Table(name = "withdrawal_requests")
public class WithdrawalRequest {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(name = "wallet_type", nullable = false, length = 15)
    private WalletType walletType;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(name = "bank_code", nullable = false, length = 20)
    private String bankCode;

    @Column(name = "bank_name", nullable = false, length = 100)
    private String bankName;

    @Column(name = "bank_account_number", nullable = false, length = 30)
    private String bankAccountNumber;

    @Column(name = "bank_account_holder", nullable = false, length = 100)
    private String bankAccountHolder;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private WithdrawalStatus status = WithdrawalStatus.PENDING;

    @Column(name = "transfer_ref", length = 100)
    private String transferRef;

    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private Long version = 0L;

    protected WithdrawalRequest() { }

    public WithdrawalRequest(User user, WalletType walletType, BigDecimal amount,
                             String bankCode, String bankName, String bankAccountNumber,
                             String bankAccountHolder, Instant now) {
        this.id = UUID.randomUUID();
        this.user = user;
        this.walletType = walletType;
        this.amount = amount;
        this.bankCode = bankCode.strip();
        this.bankName = bankName.strip();
        this.bankAccountNumber = bankAccountNumber.strip();
        this.bankAccountHolder = bankAccountHolder.strip();
        this.status = WithdrawalStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void markPaid(User admin, String transferRef, String note, Instant now) {
        this.status = WithdrawalStatus.PAID;
        this.transferRef = transferRef == null || transferRef.isBlank() ? null : transferRef.strip();
        this.reviewNote = note == null || note.isBlank() ? null : note.strip();
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void reject(User admin, String reason, Instant now) {
        this.status = WithdrawalStatus.REJECTED;
        this.reviewNote = reason == null || reason.isBlank() ? null : reason.strip();
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public User getUser() { return user; }
    public WalletType getWalletType() { return walletType; }
    public BigDecimal getAmount() { return amount; }
    public String getBankCode() { return bankCode; }
    public String getBankName() { return bankName; }
    public String getBankAccountNumber() { return bankAccountNumber; }
    public String getBankAccountHolder() { return bankAccountHolder; }
    public WithdrawalStatus getStatus() { return status; }
    public String getTransferRef() { return transferRef; }
    public String getReviewNote() { return reviewNote; }
    public User getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getVersion() { return version; }
}
