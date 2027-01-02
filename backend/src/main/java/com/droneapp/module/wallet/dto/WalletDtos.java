package com.droneapp.module.wallet.dto;

import com.droneapp.module.wallet.enums.WalletDirection;
import com.droneapp.module.wallet.enums.WalletTxCategory;
import com.droneapp.module.wallet.enums.WalletType;
import com.droneapp.module.wallet.enums.WithdrawalStatus;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class WalletDtos {
    private WalletDtos() { }

    public record BankAccountInfo(
            String bankCode,
            String bankName,
            String bankAccountNumber,
            String bankAccountHolder
    ) { }

    public record UpdateBankAccountRequest(
            @NotBlank @Size(max = 20) String bankCode,
            @NotBlank @Size(max = 100) String bankName,
            @NotBlank @Size(max = 30) String bankAccountNumber,
            @NotBlank @Size(max = 100) String bankAccountHolder
    ) { }

    public record WalletTransactionItem(
            UUID id,
            WalletType walletType,
            WalletDirection direction,
            WalletTxCategory category,
            BigDecimal amount,
            BigDecimal balanceBefore,
            BigDecimal balanceAfter,
            String refType,
            UUID refId,
            String actorName,
            String note,
            Instant createdAt
    ) { }

    public record WalletSummaryResponse(
            WalletType walletType,
            BigDecimal availableBalance,
            BigDecimal heldBalance,
            BankAccountInfo bankAccount,
            List<WalletTransactionItem> recentTransactions
    ) { }

    public record CreateTopupRequest(
            @NotNull @DecimalMin("10000") BigDecimal amount
    ) { }

    public record TopupCheckoutResponse(
            UUID topupId,
            BigDecimal amount,
            String provider,
            String gatewayRef,
            String checkoutUrl
    ) { }

    public record CreateWithdrawalRequest(
            @NotNull @DecimalMin("1000") BigDecimal amount,
            @NotBlank @Size(max = 20) String bankCode,
            @NotBlank @Size(max = 100) String bankName,
            @NotBlank @Size(max = 30) String bankAccountNumber,
            @NotBlank @Size(max = 100) String bankAccountHolder
    ) { }

    public record WithdrawalItem(
            UUID id,
            UUID userId,
            String userName,
            String userEmail,
            WalletType walletType,
            BigDecimal amount,
            String bankCode,
            String bankName,
            String bankAccountNumber,
            String bankAccountHolder,
            WithdrawalStatus status,
            String transferRef,
            String reviewNote,
            String reviewedByName,
            Instant reviewedAt,
            Instant createdAt
    ) { }

    public record AdminReviewWithdrawalRequest(
            @NotBlank String decision, // APPROVED | REJECTED
            @Size(max = 100) String transferRef,
            @Size(max = 1000) String note
    ) { }

    public record AdminWithdrawRevenueRequest(
            @NotNull @DecimalMin("1000") BigDecimal amount,
            @NotBlank @Size(max = 100) String transferRef,
            @Size(max = 1000) String note
    ) { }

    public record PlatformWalletSummaryResponse(
            BigDecimal revenueBalance,
            BigDecimal escrowBalance,
            BigDecimal totalPlatformFunds,
            BigDecimal totalCommissionEarned,
            long pendingWithdrawalsCount,
            BigDecimal pendingWithdrawalsTotal,
            List<WalletTransactionItem> recentTransactions
    ) { }
}
