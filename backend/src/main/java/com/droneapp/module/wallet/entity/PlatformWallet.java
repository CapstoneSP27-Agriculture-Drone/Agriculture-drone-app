package com.droneapp.module.wallet.entity;

import com.droneapp.shared.exception.ApiException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.time.Instant;

/** Singleton shared treasury wallet for all Admin accounts (id = 1). */
@Entity
@Table(name = "platform_wallet")
public class PlatformWallet {
    public static final short SINGLETON_ID = 1;

    @Id
    private Short id = SINGLETON_ID;

    @Column(name = "escrow_balance", nullable = false, precision = 14, scale = 0)
    private BigDecimal escrowBalance = BigDecimal.ZERO;

    @Column(name = "revenue_balance", nullable = false, precision = 14, scale = 0)
    private BigDecimal revenueBalance = BigDecimal.ZERO;

    @Column(name = "total_commission_earned", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalCommissionEarned = BigDecimal.ZERO;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private Long version = 0L;

    protected PlatformWallet() { }

    public PlatformWallet(Instant now) {
        this.id = SINGLETON_ID;
        this.escrowBalance = BigDecimal.ZERO;
        this.revenueBalance = BigDecimal.ZERO;
        this.totalCommissionEarned = BigDecimal.ZERO;
        this.updatedAt = now;
    }

    public void creditEscrow(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        this.escrowBalance = getEscrowBalance().add(amount);
        this.updatedAt = now;
    }

    public void debitEscrow(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        this.escrowBalance = getEscrowBalance().subtract(amount).max(BigDecimal.ZERO);
        this.updatedAt = now;
    }

    public void creditCommission(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        this.revenueBalance = getRevenueBalance().add(amount);
        this.totalCommissionEarned = getTotalCommissionEarned().add(amount);
        this.updatedAt = now;
    }

    public void withdrawRevenue(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AMOUNT", "Số tiền rút doanh thu phải lớn hơn 0.");
        }
        if (getRevenueBalance().compareTo(amount) < 0) {
            throw new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_REVENUE_BALANCE",
                    "Số dư doanh thu sàn không đủ để thực hiện rút.");
        }
        this.revenueBalance = getRevenueBalance().subtract(amount);
        this.updatedAt = now;
    }

    public Short getId() { return id; }
    public BigDecimal getEscrowBalance() { return escrowBalance == null ? BigDecimal.ZERO : escrowBalance; }
    public BigDecimal getRevenueBalance() { return revenueBalance == null ? BigDecimal.ZERO : revenueBalance; }
    public BigDecimal getTotalCommissionEarned() { return totalCommissionEarned == null ? BigDecimal.ZERO : totalCommissionEarned; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Long getVersion() { return version; }
}
