package com.droneapp.module.wallet.controller;

import com.droneapp.module.wallet.dto.WalletDtos;
import com.droneapp.module.wallet.service.WalletService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/wallet")
public class WalletController {
    private final WalletService wallet;

    public WalletController(WalletService wallet) {
        this.wallet = wallet;
    }

    @GetMapping
    public WalletDtos.WalletSummaryResponse getMyWallet(Authentication auth) {
        return wallet.getMyWallet(Actor.of(auth));
    }

    @GetMapping("/transactions")
    public List<WalletDtos.WalletTransactionItem> listTransactions(Authentication auth) {
        return wallet.listMyTransactions(Actor.of(auth));
    }

    @PutMapping("/bank-account")
    public WalletDtos.BankAccountInfo updateBankAccount(
            Authentication auth,
            @Valid @RequestBody WalletDtos.UpdateBankAccountRequest request) {
        return wallet.updatePartnerBankAccount(Actor.of(auth), request);
    }

    @PostMapping("/topup")
    @ResponseStatus(HttpStatus.CREATED)
    public WalletDtos.TopupCheckoutResponse initiateTopup(
            Authentication auth,
            @Valid @RequestBody WalletDtos.CreateTopupRequest request) {
        return wallet.initiateTopup(Actor.of(auth), request);
    }

    @PostMapping("/topup/{topupId}/mock-complete")
    public WalletDtos.WalletSummaryResponse completeMockTopup(
            Authentication auth,
            @PathVariable UUID topupId) {
        return wallet.completeMockTopup(Actor.of(auth), topupId);
    }

    @GetMapping("/withdrawals")
    public List<WalletDtos.WithdrawalItem> listMyWithdrawals(Authentication auth) {
        return wallet.listMyWithdrawals(Actor.of(auth));
    }

    @PostMapping("/withdrawals")
    @ResponseStatus(HttpStatus.CREATED)
    public WalletDtos.WithdrawalItem requestWithdrawal(
            Authentication auth,
            @Valid @RequestBody WalletDtos.CreateWithdrawalRequest request) {
        return wallet.requestWithdrawal(Actor.of(auth), request);
    }
}
