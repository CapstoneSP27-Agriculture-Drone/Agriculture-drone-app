package com.droneapp.module.payment.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "partner_bank_accounts")
public class PartnerBankAccount {
    @Id
    private UUID id;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "bank_code", nullable = false, length = 20)
    private String bankCode;
    @Column(name = "bank_name", nullable = false, length = 100)
    private String bankName;
    @Column(name = "account_number", nullable = false, length = 30)
    private String accountNumber;
    @Column(name = "account_holder_name", nullable = false, length = 100)
    private String accountHolderName;
    @Column(name = "is_default", nullable = false)
    private boolean defaultAccount;
    @Column(name = "verified_at")
    private Instant verifiedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected PartnerBankAccount() { }

    public PartnerBankAccount(UUID partnerId, String bankCode, String bankName, String accountNumber,
                              String accountHolderName, boolean defaultAccount, Instant now) {
        this.id = UUID.randomUUID();
        this.partnerId = partnerId;
        this.bankCode = bankCode;
        this.bankName = bankName;
        this.accountNumber = accountNumber;
        this.accountHolderName = accountHolderName;
        this.defaultAccount = defaultAccount;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPartnerId() { return partnerId; }
    public String getBankCode() { return bankCode; }
    public String getBankName() { return bankName; }
    public String getAccountNumber() { return accountNumber; }
    public String getAccountHolderName() { return accountHolderName; }
    public boolean isDefaultAccount() { return defaultAccount; }
    public Instant getVerifiedAt() { return verifiedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
