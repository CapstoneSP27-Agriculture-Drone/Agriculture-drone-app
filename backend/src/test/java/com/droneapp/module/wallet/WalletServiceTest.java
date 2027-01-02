package com.droneapp.module.wallet;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.payment.repository.PartnerEarningRepository;
import com.droneapp.module.payment.service.MockPaymentGateway;
import com.droneapp.module.wallet.dto.WalletDtos;
import com.droneapp.module.wallet.entity.PlatformWallet;
import com.droneapp.module.wallet.entity.WalletTopup;
import com.droneapp.module.wallet.entity.WalletTransaction;
import com.droneapp.module.wallet.entity.WithdrawalRequest;
import com.droneapp.module.wallet.enums.WalletType;
import com.droneapp.module.wallet.enums.WithdrawalStatus;
import com.droneapp.module.wallet.repository.PlatformWalletRepository;
import com.droneapp.module.wallet.repository.WalletTopupRepository;
import com.droneapp.module.wallet.repository.WalletTransactionRepository;
import com.droneapp.module.wallet.repository.WithdrawalRequestRepository;
import com.droneapp.module.wallet.service.WalletService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class WalletServiceTest {
    private static final Instant NOW = Instant.parse("2027-01-02T03:00:00Z");

    private UserRepository users;
    private PartnerProfileRepository partners;
    private PartnerEarningRepository earnings;
    private PlatformWalletRepository platformWallets;
    private WalletTransactionRepository transactions;
    private WalletTopupRepository topups;
    private WithdrawalRequestRepository withdrawals;
    private PlatformConfigService config;
    private NotificationDispatchService notifier;
    private WalletService service;

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        partners = mock(PartnerProfileRepository.class);
        earnings = mock(PartnerEarningRepository.class);
        platformWallets = mock(PlatformWalletRepository.class);
        transactions = mock(WalletTransactionRepository.class);
        topups = mock(WalletTopupRepository.class);
        withdrawals = mock(WithdrawalRequestRepository.class);
        config = mock(PlatformConfigService.class);
        notifier = mock(NotificationDispatchService.class);

        when(transactions.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(topups.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(withdrawals.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(platformWallets.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(config.getDecimal("MIN_WITHDRAWAL_AMOUNT")).thenReturn(new BigDecimal("50000"));
        when(config.getDecimal("MIN_TOPUP_AMOUNT")).thenReturn(new BigDecimal("10000"));

        service = new WalletService(
                users, partners, earnings, platformWallets, transactions,
                topups, withdrawals, config,
                new MockPaymentGateway(new com.droneapp.shared.config.PaymentProperties("mock", "secret", "https://sandbox.agridrone.vn")),
                notifier, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void customerTopupCreditsWalletAndPlatformEscrow() {
        UUID uid = UUID.randomUUID();
        User farmer = new User(uid, Role.FARMER, "farmer@test.vn", "+84901234567", "Nguyen Van A", NOW);
        PlatformWallet pw = new PlatformWallet(NOW);

        when(users.findById(uid)).thenReturn(Optional.of(farmer));
        when(users.lockById(uid)).thenReturn(Optional.of(farmer));
        when(platformWallets.lockById(PlatformWallet.SINGLETON_ID)).thenReturn(Optional.of(pw));
        when(transactions.findTop50ByUserIdAndWalletTypeOrderByCreatedAtDesc(uid, WalletType.CUSTOMER))
                .thenReturn(List.of());

        var checkout = service.initiateTopup(new Actor(uid, Role.FARMER),
                new WalletDtos.CreateTopupRequest(new BigDecimal("500000")));
        WalletTopup stored = new WalletTopup(farmer, new BigDecimal("500000"), "mock",
                checkout.gatewayRef(), checkout.checkoutUrl(), NOW);
        when(topups.lockById(stored.getId())).thenReturn(Optional.of(stored));

        var summary = service.completeMockTopup(new Actor(uid, Role.FARMER), stored.getId());

        assertThat(summary.availableBalance()).isEqualByComparingTo("500000");
        assertThat(pw.getEscrowBalance()).isEqualByComparingTo("500000");
    }

    @Test
    void withdrawalRequiresKycApprovedAndHoldsBalanceImmediately() {
        UUID uid = UUID.randomUUID();
        User farmer = new User(uid, Role.FARMER, "farmer@test.vn", "+84901234567", "Nguyen Van A", NOW);
        farmer.creditWallet(new BigDecimal("300000"), NOW);
        when(users.lockById(uid)).thenReturn(Optional.of(farmer));

        // Unverified KYC -> blocked
        assertThatThrownBy(() -> service.requestWithdrawal(new Actor(uid, Role.FARMER),
                new WalletDtos.CreateWithdrawalRequest(new BigDecimal("100000"), "VCB", "Vietcombank", "0123456789", "NGUYEN VAN A")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getCode()).isEqualTo("KYC_REQUIRED"));

        // Approve KYC -> succeeds and holds 100k immediately
        farmer.approveKyc(null, "OK", NOW);
        var item = service.requestWithdrawal(new Actor(uid, Role.FARMER),
                new WalletDtos.CreateWithdrawalRequest(new BigDecimal("100000"), "VCB", "Vietcombank", "0123456789", "NGUYEN VAN A"));

        assertThat(item.status()).isEqualTo(WithdrawalStatus.PENDING);
        assertThat(farmer.getWalletBalance()).isEqualByComparingTo("200000");
    }

    @Test
    void adminRejectWithdrawalRefundsBackToPartnerWallet() {
        UUID pid = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        User pilotUser = new User(pid, Role.PARTNER, "pilot@test.vn", "+84909999888", "Tran Phi Cong", NOW);
        pilotUser.approveKyc(null, "OK", NOW);
        PartnerProfile partner = new PartnerProfile(pilotUser, PartnerType.INDIVIDUAL, "Phi Cong A", "+84909999888", NOW);
        partner.creditWallet(new BigDecimal("200000"), NOW);
        User admin = new User(adminId, Role.ADMIN, "admin@test.vn", null, "Admin 1", NOW);

        WithdrawalRequest req = new WithdrawalRequest(pilotUser, WalletType.PARTNER, new BigDecimal("100000"),
                "TCB", "Techcombank", "190333333", "TRAN PHI CONG", NOW);

        when(users.findById(adminId)).thenReturn(Optional.of(admin));
        when(withdrawals.lockById(req.getId())).thenReturn(Optional.of(req));
        when(partners.lockById(pid)).thenReturn(Optional.of(partner));

        var reviewed = service.reviewWithdrawalByAdmin(new Actor(adminId, Role.ADMIN), req.getId(),
                new WalletDtos.AdminReviewWithdrawalRequest("REJECTED", null, "Sai số tài khoản ngân hàng"));

        assertThat(reviewed.status()).isEqualTo(WithdrawalStatus.REJECTED);
        assertThat(partner.getWalletBalance()).isEqualByComparingTo("300000");
    }

    @Test
    void sharedPlatformWalletTracksCommissionAndAdminRevenueWithdrawal() {
        UUID adminId = UUID.randomUUID();
        User admin = new User(adminId, Role.ADMIN, "admin@test.vn", null, "Admin Shared", NOW);
        PlatformWallet pw = new PlatformWallet(NOW);
        pw.creditEscrow(new BigDecimal("1000000"), NOW);

        when(users.findById(adminId)).thenReturn(Optional.of(admin));
        when(platformWallets.lockById(PlatformWallet.SINGLETON_ID)).thenReturn(Optional.of(pw));
        when(platformWallets.findById(PlatformWallet.SINGLETON_ID)).thenReturn(Optional.of(pw));
        when(withdrawals.findByStatusWithUserOrderByCreatedAtDesc(WithdrawalStatus.PENDING)).thenReturn(List.of());
        when(transactions.findTop100ByWalletTypeOrderByCreatedAtDesc(WalletType.PLATFORM)).thenReturn(List.of());

        service.creditPlatformCommission(new BigDecimal("100000"), null, "SERVICE_ORDER", UUID.randomUUID(), "Hoa hồng đơn", NOW);
        assertThat(pw.getRevenueBalance()).isEqualByComparingTo("100000");
        assertThat(pw.getEscrowBalance()).isEqualByComparingTo("900000");

        var summary = service.withdrawPlatformRevenue(new Actor(adminId, Role.ADMIN),
                new WalletDtos.AdminWithdrawRevenueRequest(new BigDecimal("60000"), "FT-20270102", "Rút doanh thu tháng 1"));
        assertThat(summary.revenueBalance()).isEqualByComparingTo("40000");
        verify(transactions, org.mockito.Mockito.atLeast(2)).save(any(WalletTransaction.class));

        assertThatThrownBy(() -> service.withdrawPlatformRevenue(new Actor(adminId, Role.ADMIN),
                new WalletDtos.AdminWithdrawRevenueRequest(new BigDecimal("50000"), "FT-OVER", "Vượt số dư")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getStatus()).isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void completeMockTopupIsIdempotentAndDoesNotDoubleCredit() {
        UUID uid = UUID.randomUUID();
        User farmer = new User(uid, Role.FARMER, "farmer@test.vn", "+84901234567", "Nguyen Van A", NOW);
        PlatformWallet pw = new PlatformWallet(NOW);
        WalletTopup stored = new WalletTopup(farmer, new BigDecimal("200000"), "mock",
                "TOPUP-IDEMP", "https://sandbox.agridrone.vn/wallet/topup/TOPUP-IDEMP", NOW);

        when(users.findById(uid)).thenReturn(Optional.of(farmer));
        when(users.lockById(uid)).thenReturn(Optional.of(farmer));
        when(topups.lockById(stored.getId())).thenReturn(Optional.of(stored));
        when(platformWallets.lockById(PlatformWallet.SINGLETON_ID)).thenReturn(Optional.of(pw));
        when(transactions.findTop50ByUserIdAndWalletTypeOrderByCreatedAtDesc(uid, WalletType.CUSTOMER))
                .thenReturn(List.of());

        service.completeMockTopup(new Actor(uid, Role.FARMER), stored.getId());
        var second = service.completeMockTopup(new Actor(uid, Role.FARMER), stored.getId());

        assertThat(second.availableBalance()).isEqualByComparingTo("200000");
        assertThat(pw.getEscrowBalance()).isEqualByComparingTo("200000");
    }

    @Test
    void withdrawalBelowMinimumAndInsufficientBalanceAreBlocked() {
        UUID uid = UUID.randomUUID();
        User farmer = new User(uid, Role.FARMER, "farmer@test.vn", "+84901234567", "Nguyen Van A", NOW);
        farmer.approveKyc(null, "OK", NOW);
        farmer.creditWallet(new BigDecimal("100000"), NOW);
        when(users.lockById(uid)).thenReturn(Optional.of(farmer));

        assertThatThrownBy(() -> service.requestWithdrawal(new Actor(uid, Role.FARMER),
                new WalletDtos.CreateWithdrawalRequest(new BigDecimal("20000"), "VCB", "Vietcombank", "0123", "NGUYEN VAN A")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getCode()).isEqualTo("WITHDRAWAL_BELOW_MINIMUM"));

        assertThatThrownBy(() -> service.requestWithdrawal(new Actor(uid, Role.FARMER),
                new WalletDtos.CreateWithdrawalRequest(new BigDecimal("150000"), "VCB", "Vietcombank", "0123", "NGUYEN VAN A")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getCode()).isEqualTo("INSUFFICIENT_WALLET_BALANCE"));
    }

    @Test
    void adminApproveWithdrawalValidatesRefDebitsEscrowAndBlocksDoubleReview() {
        UUID uid = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        User farmer = new User(uid, Role.FARMER, "farmer@test.vn", "+84901234567", "Nguyen Van A", NOW);
        User admin = new User(adminId, Role.ADMIN, "admin@test.vn", null, "Admin 1", NOW);
        PlatformWallet pw = new PlatformWallet(NOW);
        pw.creditEscrow(new BigDecimal("500000"), NOW);
        WithdrawalRequest req = new WithdrawalRequest(farmer, WalletType.CUSTOMER, new BigDecimal("150000"),
                "VCB", "Vietcombank", "0123456789", "NGUYEN VAN A", NOW);

        when(users.findById(adminId)).thenReturn(Optional.of(admin));
        when(withdrawals.lockById(req.getId())).thenReturn(Optional.of(req));
        when(platformWallets.lockById(PlatformWallet.SINGLETON_ID)).thenReturn(Optional.of(pw));

        // Missing transferRef -> 400 TRANSFER_REF_REQUIRED
        assertThatThrownBy(() -> service.reviewWithdrawalByAdmin(new Actor(adminId, Role.ADMIN), req.getId(),
                new WalletDtos.AdminReviewWithdrawalRequest("APPROVED", "  ", null)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getCode()).isEqualTo("TRANSFER_REF_REQUIRED"));

        // Missing reject reason -> 400 REJECT_REASON_REQUIRED
        assertThatThrownBy(() -> service.reviewWithdrawalByAdmin(new Actor(adminId, Role.ADMIN), req.getId(),
                new WalletDtos.AdminReviewWithdrawalRequest("REJECTED", null, "")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getCode()).isEqualTo("REJECT_REASON_REQUIRED"));

        // Valid approve -> PAID & debits platform escrow
        var paid = service.reviewWithdrawalByAdmin(new Actor(adminId, Role.ADMIN), req.getId(),
                new WalletDtos.AdminReviewWithdrawalRequest("APPROVED", "FT-998877", "Đã chuyển"));
        assertThat(paid.status()).isEqualTo(WithdrawalStatus.PAID);
        assertThat(paid.transferRef()).isEqualTo("FT-998877");
        assertThat(pw.getEscrowBalance()).isEqualByComparingTo("350000");

        // Second review on already PAID request -> 409 WITHDRAWAL_ALREADY_REVIEWED
        assertThatThrownBy(() -> service.reviewWithdrawalByAdmin(new Actor(adminId, Role.ADMIN), req.getId(),
                new WalletDtos.AdminReviewWithdrawalRequest("REJECTED", null, "Thử từ chối lại")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).getCode()).isEqualTo("WITHDRAWAL_ALREADY_REVIEWED"));
    }
}
