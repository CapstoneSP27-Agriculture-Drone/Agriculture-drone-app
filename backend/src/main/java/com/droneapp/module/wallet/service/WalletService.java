package com.droneapp.module.wallet.service;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.payment.entity.PartnerEarning;
import com.droneapp.module.payment.enums.PartnerEarningStatus;
import com.droneapp.module.payment.repository.PartnerEarningRepository;
import com.droneapp.module.payment.service.MockPaymentGateway;
import com.droneapp.module.payment.service.PaymentGateway;
import com.droneapp.module.wallet.dto.WalletDtos;
import com.droneapp.module.wallet.entity.PlatformWallet;
import com.droneapp.module.wallet.entity.WalletTopup;
import com.droneapp.module.wallet.entity.WalletTransaction;
import com.droneapp.module.wallet.entity.WithdrawalRequest;
import com.droneapp.module.wallet.enums.TopupStatus;
import com.droneapp.module.wallet.enums.WalletDirection;
import com.droneapp.module.wallet.enums.WalletTxCategory;
import com.droneapp.module.wallet.enums.WalletType;
import com.droneapp.module.wallet.enums.WithdrawalStatus;
import com.droneapp.module.wallet.repository.PlatformWalletRepository;
import com.droneapp.module.wallet.repository.WalletTopupRepository;
import com.droneapp.module.wallet.repository.WalletTransactionRepository;
import com.droneapp.module.wallet.repository.WithdrawalRequestRepository;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class WalletService {
    private static final BigDecimal DEFAULT_MIN_WITHDRAWAL = new BigDecimal("50000");
    private static final BigDecimal DEFAULT_MIN_TOPUP = new BigDecimal("10000");

    private final UserRepository users;
    private final PartnerProfileRepository partners;
    private final PartnerEarningRepository earnings;
    private final PlatformWalletRepository platformWallets;
    private final WalletTransactionRepository transactions;
    private final WalletTopupRepository topups;
    private final WithdrawalRequestRepository withdrawals;
    private final PlatformConfigService config;
    private final PaymentGateway paymentGateway;
    private final NotificationDispatchService notifier;
    private final Clock clock;

    public WalletService(UserRepository users,
                         PartnerProfileRepository partners,
                         PartnerEarningRepository earnings,
                         PlatformWalletRepository platformWallets,
                         WalletTransactionRepository transactions,
                         WalletTopupRepository topups,
                         WithdrawalRequestRepository withdrawals,
                         PlatformConfigService config,
                         PaymentGateway paymentGateway,
                         NotificationDispatchService notifier,
                         Clock clock) {
        this.users = users;
        this.partners = partners;
        this.earnings = earnings;
        this.platformWallets = platformWallets;
        this.transactions = transactions;
        this.topups = topups;
        this.withdrawals = withdrawals;
        this.config = config;
        this.paymentGateway = paymentGateway;
        this.notifier = notifier;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public WalletDtos.WalletSummaryResponse getMyWallet(Actor actor) {
        UUID uid = Objects.requireNonNull(actor.userId());
        User user = users.findById(uid).orElseThrow(UserService::notFound);

        if (user.getRole() == Role.PARTNER || user.getRole() == Role.PILOT) {
            PartnerProfile partner = partners.findById(uid).orElse(null);
            BigDecimal available = partner != null && partner.getWalletBalance() != null
                    ? partner.getWalletBalance()
                    : BigDecimal.ZERO;
            BigDecimal held = earnings.findByPartnerUserIdOrderByCreatedAtDesc(uid).stream()
                    .filter(e -> e.getStatus() == PartnerEarningStatus.HELD)
                    .map(PartnerEarning::getNetAmount)
                    .filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            WalletDtos.BankAccountInfo bank = partner != null && partner.getBankAccountNumber() != null
                    ? new WalletDtos.BankAccountInfo(
                            partner.getBankCode(), partner.getBankName(),
                            partner.getBankAccountNumber(), partner.getBankAccountHolder())
                    : null;
            List<WalletDtos.WalletTransactionItem> txs = transactions
                    .findTop50ByUserIdAndWalletTypeOrderByCreatedAtDesc(uid, WalletType.PARTNER)
                    .stream().map(WalletService::toTxItem).toList();
            return new WalletDtos.WalletSummaryResponse(WalletType.PARTNER, available, held, bank, txs);
        }

        BigDecimal available = user.getWalletBalance();
        List<WalletDtos.WalletTransactionItem> txs = transactions
                .findTop50ByUserIdAndWalletTypeOrderByCreatedAtDesc(uid, WalletType.CUSTOMER)
                .stream().map(WalletService::toTxItem).toList();
        return new WalletDtos.WalletSummaryResponse(WalletType.CUSTOMER, available, BigDecimal.ZERO, null, txs);
    }

    @Transactional(readOnly = true)
    public List<WalletDtos.WalletTransactionItem> listMyTransactions(Actor actor) {
        UUID uid = Objects.requireNonNull(actor.userId());
        User user = users.findById(uid).orElseThrow(UserService::notFound);
        WalletType type = (user.getRole() == Role.PARTNER || user.getRole() == Role.PILOT)
                ? WalletType.PARTNER
                : WalletType.CUSTOMER;
        return transactions.findTop50ByUserIdAndWalletTypeOrderByCreatedAtDesc(uid, type)
                .stream().map(WalletService::toTxItem).toList();
    }

    @Transactional
    public WalletDtos.BankAccountInfo updatePartnerBankAccount(Actor actor, WalletDtos.UpdateBankAccountRequest req) {
        UUID uid = Objects.requireNonNull(actor.userId());
        PartnerProfile partner = partners.lockById(uid)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "PARTNER_REQUIRED",
                        "Cần có hồ sơ đối tác bay trước khi lưu tài khoản ngân hàng."));
        partner.updateBankAccount(req.bankCode(), req.bankName(), req.bankAccountNumber(), req.bankAccountHolder(), clock.instant());
        partners.save(partner);
        return new WalletDtos.BankAccountInfo(
                partner.getBankCode(), partner.getBankName(),
                partner.getBankAccountNumber(), partner.getBankAccountHolder());
    }

    /** Nạp tiền vào ví Khách hàng (tạo giao dịch Top-up). */
    @Transactional
    public WalletDtos.TopupCheckoutResponse initiateTopup(Actor actor, WalletDtos.CreateTopupRequest req) {
        UUID uid = Objects.requireNonNull(actor.userId());
        User user = users.findById(uid).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
        }
        BigDecimal minTopup = getSettingDecimalOrDefault("MIN_TOPUP_AMOUNT", DEFAULT_MIN_TOPUP);
        BigDecimal amount = req.amount().setScale(0, RoundingMode.HALF_UP);
        if (amount.compareTo(minTopup) < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "TOPUP_BELOW_MINIMUM",
                    "Số tiền nạp tối thiểu là " + minTopup + " VND.");
        }

        Instant now = clock.instant();
        String provider = paymentGateway != null ? paymentGateway.providerName() : "mock";
        String ref = "TOPUP-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String checkoutUrl = "https://sandbox.agridrone.vn/wallet/topup/" + ref;

        WalletTopup topup = topups.save(new WalletTopup(user, amount, provider, ref, checkoutUrl, now));
        return new WalletDtos.TopupCheckoutResponse(topup.getId(), amount, provider, ref, checkoutUrl);
    }

    /** Hoàn tất nạp tiền giả lập (khi PAYMENT_PROVIDER=mock) — idempotent. */
    @Transactional
    public WalletDtos.WalletSummaryResponse completeMockTopup(Actor actor, UUID topupId) {
        if (paymentGateway != null && !(paymentGateway instanceof MockPaymentGateway)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MOCK_DISABLED",
                    "Giả lập nạp ví chỉ khả dụng ở môi trường PAYMENT_PROVIDER=mock.");
        }
        WalletTopup topup = topups.lockById(Objects.requireNonNull(topupId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "TOPUP_NOT_FOUND",
                        "Không tìm thấy giao dịch nạp tiền."));
        UUID uid = Objects.requireNonNull(actor.userId());
        if (!topup.getUser().getId().equals(uid) && !actor.is(Role.ADMIN)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không có quyền xác nhận giao dịch này.");
        }
        if (topup.getStatus() == TopupStatus.PAID) {
            return getMyWallet(actor);
        }

        Instant now = clock.instant();
        String hash = MockPaymentGateway.sha256Hex("TOPUP:" + topup.getId());
        topup.markPaid(topup.getGatewayRef(), hash, now);
        topups.save(topup);

        creditCustomerWallet(topup.getUser().getId(), topup.getAmount(), WalletTxCategory.TOPUP,
                "WALLET_TOPUP", topup.getId(), "Nạp tiền vào ví (" + topup.getGatewayRef() + ")", now);
        creditPlatformEscrow(topup.getAmount(), topup.getUser(), "WALLET_TOPUP", topup.getId(),
                "Khách nạp tiền vào ví (" + topup.getGatewayRef() + ")", now);

        return getMyWallet(actor);
    }

    /** Tạo yêu cầu rút tiền về ngân hàng (chỉ user đã KYC APPROVED; trừ tạm ngay để chống double-spend). */
    @Transactional
    public WalletDtos.WithdrawalItem requestWithdrawal(Actor actor, WalletDtos.CreateWithdrawalRequest req) {
        UUID uid = Objects.requireNonNull(actor.userId());
        User user = users.lockById(uid).orElseThrow(UserService::notFound);
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
        }
        if (!user.isKycApproved()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "KYC_REQUIRED",
                    "Bạn cần hoàn tất xác thực danh tính (KYC) trước khi rút tiền.");
        }

        BigDecimal minWithdraw = getSettingDecimalOrDefault("MIN_WITHDRAWAL_AMOUNT", DEFAULT_MIN_WITHDRAWAL);
        BigDecimal amount = req.amount().setScale(0, RoundingMode.HALF_UP);
        if (amount.compareTo(minWithdraw) < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "WITHDRAWAL_BELOW_MINIMUM",
                    "Số tiền rút tối thiểu là " + minWithdraw + " VND.");
        }

        Instant now = clock.instant();
        WalletType walletType = (user.getRole() == Role.PARTNER || user.getRole() == Role.PILOT)
                ? WalletType.PARTNER
                : WalletType.CUSTOMER;

        WithdrawalRequest saved;
        if (walletType == WalletType.PARTNER) {
            PartnerProfile partner = partners.lockById(uid)
                    .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "PARTNER_REQUIRED",
                            "Không tìm thấy ví đối tác bay."));
            BigDecimal before = partner.getWalletBalance() == null ? BigDecimal.ZERO : partner.getWalletBalance();
            partner.debitWallet(amount, now);
            partner.updateBankAccount(req.bankCode(), req.bankName(), req.bankAccountNumber(), req.bankAccountHolder(), now);
            partners.save(partner);
            saved = withdrawals.save(new WithdrawalRequest(user, WalletType.PARTNER, amount,
                    req.bankCode(), req.bankName(), req.bankAccountNumber(), req.bankAccountHolder(), now));
            transactions.save(new WalletTransaction(user, user, WalletType.PARTNER, WalletDirection.DEBIT,
                    WalletTxCategory.WITHDRAWAL_HOLD, amount, before, partner.getWalletBalance(),
                    "WITHDRAWAL", saved.getId(),
                    "Tạm giữ tiền cho yêu cầu rút về " + req.bankName() + " (" + req.bankAccountNumber() + ")", now));
        } else {
            BigDecimal before = user.getWalletBalance();
            if (before.compareTo(amount) < 0) {
                throw new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_WALLET_BALANCE",
                        "Số dư khả dụng trong ví không đủ để rút.");
            }
            user.debitWalletUpTo(amount, now);
            users.save(user);
            saved = withdrawals.save(new WithdrawalRequest(user, WalletType.CUSTOMER, amount,
                    req.bankCode(), req.bankName(), req.bankAccountNumber(), req.bankAccountHolder(), now));
            transactions.save(new WalletTransaction(user, user, WalletType.CUSTOMER, WalletDirection.DEBIT,
                    WalletTxCategory.WITHDRAWAL_HOLD, amount, before, user.getWalletBalance(),
                    "WITHDRAWAL", saved.getId(),
                    "Tạm giữ tiền cho yêu cầu rút về " + req.bankName() + " (" + req.bankAccountNumber() + ")", now));
        }

        notifier.notifyUser(user, "WITHDRAWAL_REQUESTED",
                "Đã tạo yêu cầu rút tiền",
                "Yêu cầu rút " + amount + " VND về " + req.bankName() + " đang chờ Quản trị viên duyệt.",
                "WITHDRAWAL", saved.getId(), now);

        return toWithdrawalItem(saved);
    }

    @Transactional(readOnly = true)
    public List<WalletDtos.WithdrawalItem> listMyWithdrawals(Actor actor) {
        UUID uid = Objects.requireNonNull(actor.userId());
        return withdrawals.findByUserIdOrderByCreatedAtDesc(uid).stream()
                .map(WalletService::toWithdrawalItem)
                .toList();
    }

    // ==================== ADMIN SHARED PLATFORM WALLET ====================

    @Transactional(readOnly = true)
    public WalletDtos.PlatformWalletSummaryResponse getPlatformWalletSummary() {
        PlatformWallet pw = platformWallets.findById(PlatformWallet.SINGLETON_ID)
                .orElseGet(() -> new PlatformWallet(clock.instant()));
        List<WithdrawalRequest> pending = withdrawals.findByStatusWithUserOrderByCreatedAtDesc(WithdrawalStatus.PENDING);
        BigDecimal pendingTotal = pending.stream()
                .map(WithdrawalRequest::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        List<WalletDtos.WalletTransactionItem> txs = transactions
                .findTop100ByWalletTypeOrderByCreatedAtDesc(WalletType.PLATFORM)
                .stream().map(WalletService::toTxItem).toList();
        return new WalletDtos.PlatformWalletSummaryResponse(
                pw.getRevenueBalance(),
                pw.getEscrowBalance(),
                pw.getRevenueBalance().add(pw.getEscrowBalance()),
                pw.getTotalCommissionEarned(),
                pending.size(),
                pendingTotal,
                txs
        );
    }

    /** Admin rút doanh thu hoa hồng từ ví sàn dùng chung (ghi rõ Admin nào thực hiện). */
    @Transactional
    public WalletDtos.PlatformWalletSummaryResponse withdrawPlatformRevenue(
            Actor adminActor, WalletDtos.AdminWithdrawRevenueRequest req) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        Instant now = clock.instant();
        PlatformWallet pw = lockOrInitPlatformWallet(now);
        BigDecimal amount = req.amount().setScale(0, RoundingMode.HALF_UP);
        BigDecimal before = pw.getRevenueBalance();
        pw.withdrawRevenue(amount, now);
        platformWallets.save(pw);

        String note = "Rút doanh thu sàn (Mã GD: " + req.transferRef().strip() + ")"
                + (req.note() != null && !req.note().isBlank() ? " — " + req.note().strip() : "");
        transactions.save(new WalletTransaction(
                null, admin, WalletType.PLATFORM, WalletDirection.DEBIT,
                WalletTxCategory.PLATFORM_WITHDRAW, amount, before, pw.getRevenueBalance(),
                "PLATFORM_WALLET", null, note, now));

        return getPlatformWalletSummary();
    }

    @Transactional(readOnly = true)
    public List<WalletDtos.WithdrawalItem> listWithdrawalsForAdmin(WithdrawalStatus status) {
        List<WithdrawalRequest> list = status == null
                ? withdrawals.findAllWithUserOrderByCreatedAtDesc()
                : withdrawals.findByStatusWithUserOrderByCreatedAtDesc(status);
        return list.stream().map(WalletService::toWithdrawalItem).toList();
    }

    @Transactional
    public WalletDtos.WithdrawalItem reviewWithdrawalByAdmin(
            Actor adminActor, UUID withdrawalId, WalletDtos.AdminReviewWithdrawalRequest req) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        WithdrawalRequest w = withdrawals.lockById(Objects.requireNonNull(withdrawalId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "WITHDRAWAL_NOT_FOUND",
                        "Không tìm thấy yêu cầu rút tiền."));
        if (w.getStatus() != WithdrawalStatus.PENDING) {
            throw new ApiException(HttpStatus.CONFLICT, "WITHDRAWAL_ALREADY_REVIEWED",
                    "Yêu cầu rút tiền này đã được xử lý trước đó.");
        }

        Instant now = clock.instant();
        String decision = req.decision().strip().toUpperCase(Locale.ROOT);
        if ("APPROVED".equals(decision) || "PAID".equals(decision)) {
            if (req.transferRef() == null || req.transferRef().isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "TRANSFER_REF_REQUIRED",
                        "Vui lòng nhập mã giao dịch chuyển khoản ngân hàng.");
            }
            w.markPaid(admin, req.transferRef(), req.note(), now);
            withdrawals.save(w);

            // Trừ ngăn tiền giữ hộ (escrow) của ví sàn dùng chung
            debitPlatformEscrow(w.getAmount(), admin, "WITHDRAWAL", w.getId(),
                    "Giải ngân rút tiền " + w.getUser().getFullName() + " (Mã GD: " + req.transferRef().strip() + ")", now);

            notifier.notifyUser(w.getUser(), "WITHDRAWAL_PAID",
                    "Rút tiền thành công",
                    "Đã chuyển " + w.getAmount() + " VND về " + w.getBankName() + " (" + w.getBankAccountNumber()
                            + "). Mã GD: " + req.transferRef().strip(),
                    "WITHDRAWAL", w.getId(), now);
        } else if ("REJECTED".equals(decision)) {
            if (req.note() == null || req.note().isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "REJECT_REASON_REQUIRED",
                        "Vui lòng nhập lý do từ chối yêu cầu rút tiền.");
            }
            w.reject(admin, req.note(), now);
            withdrawals.save(w);

            // Hoàn lại tiền vào đúng ví user
            if (w.getWalletType() == WalletType.PARTNER) {
                creditPartnerWallet(w.getUser().getId(), w.getAmount(), WalletTxCategory.WITHDRAWAL_REFUND,
                        admin, "WITHDRAWAL", w.getId(), "Hoàn tiền do yêu cầu rút bị từ chối: " + req.note().strip(), now);
            } else {
                creditCustomerWallet(w.getUser().getId(), w.getAmount(), WalletTxCategory.WITHDRAWAL_REFUND,
                        "WITHDRAWAL", w.getId(), "Hoàn tiền do yêu cầu rút bị từ chối: " + req.note().strip(), now);
            }

            notifier.notifyUser(w.getUser(), "WITHDRAWAL_REJECTED",
                    "Yêu cầu rút tiền bị từ chối",
                    "Yêu cầu rút " + w.getAmount() + " VND bị từ chối (" + req.note().strip()
                            + "). Tiền đã được hoàn lại vào ví của bạn.",
                    "WITHDRAWAL", w.getId(), now);
        } else {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DECISION",
                    "Quyết định duyệt phải là APPROVED hoặc REJECTED.");
        }

        return toWithdrawalItem(w);
    }

    // ==================== INTERNAL LEDGER HELPERS FOR ORDERS ====================

    @Transactional
    public void creditCustomerWallet(UUID userId, BigDecimal amount, WalletTxCategory category,
                                     String refType, UUID refId, String note, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        User user = users.lockById(Objects.requireNonNull(userId)).orElseThrow(UserService::notFound);
        BigDecimal before = user.getWalletBalance();
        user.creditWallet(amount, now);
        users.save(user);
        transactions.save(new WalletTransaction(user, null, WalletType.CUSTOMER, WalletDirection.CREDIT,
                category, amount, before, user.getWalletBalance(), refType, refId, note, now));
    }

    @Transactional
    public void recordCustomerWalletDebitLedger(User farmer, BigDecimal amount, BigDecimal balanceBefore,
                                                WalletTxCategory category, String refType, UUID refId,
                                                String note, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        transactions.save(new WalletTransaction(farmer, farmer, WalletType.CUSTOMER, WalletDirection.DEBIT,
                category, amount, balanceBefore, farmer.getWalletBalance(), refType, refId, note, now));
    }

    @Transactional
    public void recordCustomerWalletCreditLedger(User farmer, BigDecimal amount, BigDecimal balanceBefore,
                                                 WalletTxCategory category, String refType, UUID refId,
                                                 String note, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        transactions.save(new WalletTransaction(farmer, null, WalletType.CUSTOMER, WalletDirection.CREDIT,
                category, amount, balanceBefore, farmer.getWalletBalance(), refType, refId, note, now));
    }

    @Transactional
    public void creditPartnerWallet(UUID partnerUserId, BigDecimal amount, WalletTxCategory category,
                                    User actor, String refType, UUID refId, String note, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        PartnerProfile partner = partners.lockById(Objects.requireNonNull(partnerUserId)).orElse(null);
        if (partner == null) return;
        BigDecimal before = partner.getWalletBalance() == null ? BigDecimal.ZERO : partner.getWalletBalance();
        partner.creditWallet(amount, now);
        partners.save(partner);
        transactions.save(new WalletTransaction(partner.getUser(), actor, WalletType.PARTNER, WalletDirection.CREDIT,
                category, amount, before, partner.getWalletBalance(), refType, refId, note, now));
    }

    @Transactional
    public void creditPlatformEscrow(BigDecimal amount, User actor, String refType, UUID refId, String note, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        PlatformWallet pw = lockOrInitPlatformWallet(now);
        BigDecimal before = pw.getEscrowBalance();
        pw.creditEscrow(amount, now);
        platformWallets.save(pw);
        transactions.save(new WalletTransaction(null, actor, WalletType.PLATFORM, WalletDirection.CREDIT,
                WalletTxCategory.ESCROW_IN, amount, before, pw.getEscrowBalance(), refType, refId, note, now));
    }

    @Transactional
    public void debitPlatformEscrow(BigDecimal amount, User actor, String refType, UUID refId, String note, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        PlatformWallet pw = lockOrInitPlatformWallet(now);
        BigDecimal before = pw.getEscrowBalance();
        pw.debitEscrow(amount, now);
        platformWallets.save(pw);
        transactions.save(new WalletTransaction(null, actor, WalletType.PLATFORM, WalletDirection.DEBIT,
                WalletTxCategory.ESCROW_OUT, amount, before, pw.getEscrowBalance(), refType, refId, note, now));
    }

    @Transactional
    public void creditPlatformCommission(BigDecimal commission, User actor, String refType, UUID refId, String note, Instant now) {
        if (commission == null || commission.compareTo(BigDecimal.ZERO) <= 0) return;
        PlatformWallet pw = lockOrInitPlatformWallet(now);
        BigDecimal before = pw.getRevenueBalance();
        pw.debitEscrow(commission, now);
        pw.creditCommission(commission, now);
        platformWallets.save(pw);
        transactions.save(new WalletTransaction(null, actor, WalletType.PLATFORM, WalletDirection.CREDIT,
                WalletTxCategory.PLATFORM_COMMISSION, commission, before, pw.getRevenueBalance(),
                refType, refId, note, now));
    }

    private PlatformWallet lockOrInitPlatformWallet(Instant now) {
        return platformWallets.lockById(PlatformWallet.SINGLETON_ID)
                .orElseGet(() -> platformWallets.save(new PlatformWallet(now)));
    }

    private BigDecimal getSettingDecimalOrDefault(String key, BigDecimal fallback) {
        try {
            BigDecimal val = config.getDecimal(key);
            return val != null && val.compareTo(BigDecimal.ZERO) > 0 ? val : fallback;
        } catch (Exception ex) {
            return fallback;
        }
    }

    private static WalletDtos.WalletTransactionItem toTxItem(WalletTransaction tx) {
        return new WalletDtos.WalletTransactionItem(
                tx.getId(),
                tx.getWalletType(),
                tx.getDirection(),
                tx.getCategory(),
                tx.getAmount(),
                tx.getBalanceBefore(),
                tx.getBalanceAfter(),
                tx.getRefType(),
                tx.getRefId(),
                tx.getActor() != null ? tx.getActor().getFullName() : null,
                tx.getNote(),
                tx.getCreatedAt()
        );
    }

    private static WalletDtos.WithdrawalItem toWithdrawalItem(WithdrawalRequest w) {
        return new WalletDtos.WithdrawalItem(
                w.getId(),
                w.getUser().getId(),
                w.getUser().getFullName(),
                w.getUser().getEmail(),
                w.getWalletType(),
                w.getAmount(),
                w.getBankCode(),
                w.getBankName(),
                w.getBankAccountNumber(),
                w.getBankAccountHolder(),
                w.getStatus(),
                w.getTransferRef(),
                w.getReviewNote(),
                w.getReviewedBy() != null ? w.getReviewedBy().getFullName() : null,
                w.getReviewedAt(),
                w.getCreatedAt()
        );
    }
}
