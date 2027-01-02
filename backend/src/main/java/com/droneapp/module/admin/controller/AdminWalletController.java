package com.droneapp.module.admin.controller;

import com.droneapp.module.wallet.dto.WalletDtos;
import com.droneapp.module.wallet.enums.WithdrawalStatus;
import com.droneapp.module.wallet.service.WalletService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Ví sàn dùng chung cho tất cả tài khoản Admin & duyệt yêu cầu rút tiền. */
@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminWalletController {
    private final WalletService wallet;

    public AdminWalletController(WalletService wallet) {
        this.wallet = wallet;
    }

    @GetMapping("/wallet")
    public WalletDtos.PlatformWalletSummaryResponse getPlatformWallet() {
        return wallet.getPlatformWalletSummary();
    }

    @PostMapping("/wallet/withdraw-revenue")
    public WalletDtos.PlatformWalletSummaryResponse withdrawRevenue(
            Authentication auth,
            @Valid @RequestBody WalletDtos.AdminWithdrawRevenueRequest request) {
        return wallet.withdrawPlatformRevenue(Actor.of(auth), request);
    }

    @GetMapping("/withdrawals")
    public List<WalletDtos.WithdrawalItem> listWithdrawals(
            @RequestParam(required = false) WithdrawalStatus status) {
        return wallet.listWithdrawalsForAdmin(status);
    }

    @PostMapping("/withdrawals/{withdrawalId}/review")
    public WalletDtos.WithdrawalItem reviewWithdrawal(
            Authentication auth,
            @PathVariable UUID withdrawalId,
            @Valid @RequestBody WalletDtos.AdminReviewWithdrawalRequest request) {
        return wallet.reviewWithdrawalByAdmin(Actor.of(auth), withdrawalId, request);
    }
}
