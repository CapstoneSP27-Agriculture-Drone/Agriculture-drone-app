package com.droneapp.module.order.service;

import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.repository.FieldRepository;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.farm.service.GardenService;
import com.droneapp.module.farm.service.GeoPolygonMath;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.order.dto.OrderDtos;
import com.droneapp.module.order.entity.MatchingOffer;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.CancelReason;
import com.droneapp.module.order.enums.CancellationSource;
import com.droneapp.module.order.enums.MatchingOfferStatus;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.repository.MatchingOfferRepository;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.payment.entity.Contract;
import com.droneapp.module.payment.entity.PartnerEarning;
import com.droneapp.module.payment.entity.Payment;
import com.droneapp.module.payment.enums.PartnerEarningStatus;
import com.droneapp.module.payment.enums.PaymentStatus;
import com.droneapp.module.payment.enums.PaymentType;
import com.droneapp.module.payment.repository.ContractRepository;
import com.droneapp.module.payment.repository.PartnerEarningRepository;
import com.droneapp.module.payment.repository.PaymentRepository;
import com.droneapp.module.payment.service.MockPaymentGateway;
import com.droneapp.module.payment.service.PaymentGateway;
import com.droneapp.module.wallet.enums.WalletTxCategory;
import com.droneapp.module.wallet.service.WalletService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
public class OrderService {
    private static final String CONTRACT_TEMPLATE_VERSION = "flow3-v1";
    private static final Set<OrderStatus> PHONE_UNLOCKED_STATUSES = EnumSet.of(
            OrderStatus.SCHEDULED,
            OrderStatus.IN_PROGRESS,
            OrderStatus.PENDING_ACCEPTANCE,
            OrderStatus.AWAITING_ACCEPTANCE,
            OrderStatus.AWAITING_FINAL_PAYMENT,
            OrderStatus.COMPLETED,
            OrderStatus.DISPUTED
    );

    private final UserRepository users;
    private final FieldRepository fields;
    private final NoFlyZoneRepository noFlyZones;
    private final PartnerProfileRepository partners;
    private final DroneRepository drones;
    private final ServiceOrderRepository orders;
    private final MatchingOfferRepository offers;
    private final ContractRepository contracts;
    private final PaymentRepository payments;
    private final PartnerEarningRepository earnings;
    private final AuditLogRepository auditLogs;
    private final NotificationDispatchService notifier;
    private final PartnerMatchingService matching;
    private final OrderPricingService pricing;
    private final PlatformConfigService config;
    private final PaymentGateway paymentGateway;
    private final ObjectMapper json;
    private final Clock clock;
    private final WalletService walletService;

    public OrderService(UserRepository users,
                        FieldRepository fields,
                        NoFlyZoneRepository noFlyZones,
                        PartnerProfileRepository partners,
                        DroneRepository drones,
                        ServiceOrderRepository orders,
                        MatchingOfferRepository offers,
                        ContractRepository contracts,
                        PaymentRepository payments,
                        PartnerEarningRepository earnings,
                        AuditLogRepository auditLogs,
                        NotificationDispatchService notifier,
                        PartnerMatchingService matching,
                        OrderPricingService pricing,
                        PlatformConfigService config,
                        PaymentGateway paymentGateway,
                        ObjectMapper json,
                        Clock clock) {
        this(users, fields, noFlyZones, partners, drones, orders, offers, contracts, payments, earnings,
                auditLogs, notifier, matching, pricing, config, paymentGateway, json, clock, null);
    }

    @Autowired
    public OrderService(UserRepository users,
                        FieldRepository fields,
                        NoFlyZoneRepository noFlyZones,
                        PartnerProfileRepository partners,
                        DroneRepository drones,
                        ServiceOrderRepository orders,
                        MatchingOfferRepository offers,
                        ContractRepository contracts,
                        PaymentRepository payments,
                        PartnerEarningRepository earnings,
                        AuditLogRepository auditLogs,
                        NotificationDispatchService notifier,
                        PartnerMatchingService matching,
                        OrderPricingService pricing,
                        PlatformConfigService config,
                        PaymentGateway paymentGateway,
                        ObjectMapper json,
                        Clock clock,
                        @Nullable WalletService walletService) {
        this.users = users;
        this.fields = fields;
        this.noFlyZones = noFlyZones;
        this.partners = partners;
        this.drones = drones;
        this.orders = orders;
        this.offers = offers;
        this.contracts = contracts;
        this.payments = payments;
        this.earnings = earnings;
        this.auditLogs = auditLogs;
        this.notifier = notifier;
        this.matching = matching;
        this.pricing = pricing;
        this.config = config;
        this.paymentGateway = paymentGateway;
        this.json = json;
        this.clock = clock;
        this.walletService = walletService;
    }

    @Transactional
    public OrderDtos.OrderResponse createOrder(Actor actor, OrderDtos.CreateOrderRequest request) {
        User farmer = users.findById(Objects.requireNonNull(actor.userId())).orElseThrow(UserService::notFound);
        if (!farmer.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
        }
        // #8: Chặn khách hàng đang bị khóa đặt đơn do còn nợ thanh toán
        if (farmer.isOrderBookingLocked()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "BOOKING_LOCKED",
                    "Tài khoản của bạn đang bị tạm khóa đặt đơn do còn khoản thanh toán chưa hoàn tất.");
        }

        Field field = fields.findById(Objects.requireNonNull(request.fieldId()))
                .filter(f -> f.getDeletedAt() == null)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "GARDEN_NOT_FOUND", "Không tìm thấy thửa ruộng."));
        if (!field.getFarm().getFarmer().getId().equals(farmer.getId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn chỉ có thể tạo hợp đồng cho thửa ruộng của mình.");
        }
        if (field.getReviewStatus() != GardenReviewStatus.APPROVED) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "GARDEN_NOT_APPROVED",
                    "Chỉ thửa ruộng đã được duyệt online (APPROVED) mới có thể tạo hợp đồng bay.");
        }

        // #11: Chặn đặt 2 đơn đang hoạt động cùng thửa ruộng, cùng ngày bay
        if (orders.existsActiveOrderForFieldOnDate(field.getId(), request.flightDate())) {
            throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_ORDER_ON_DATE",
                    "Thửa ruộng này đã có đơn hàng đang hoạt động vào ngày " + request.flightDate() + ".");
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, GardenService.VN_ZONE);
        int minLeadDays = config.getInt("MIN_LEAD_DAYS");
        LocalDate minFlightDate = today.plusDays(minLeadDays);
        if (request.flightDate().isBefore(minFlightDate)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "LEAD_TIME_TOO_SHORT",
                    "Ngày bay phải cách hôm nay tối thiểu " + minLeadDays + " ngày (sớm nhất: " + minFlightDate + ").");
        }

        // No-fly zone check #2 on the exact requested flightDate (catches temporary restrictions)
        assertNoFlyZoneClear(field, request.flightDate());

        int offerTimeoutHours = config.getInt("OFFER_TIMEOUT_HOURS");
        Instant offerExpiresAt = now.plus(offerTimeoutHours, ChronoUnit.HOURS);
        String orderCode = generateOrderCode(now);

        ServiceOrder order = ServiceOrder.createFlow3Contract(
                orderCode, farmer, field, request.flightDate(), request.pesticideNote(), offerExpiresAt, now);
        orders.save(order);

        List<PartnerMatchingService.EligibleCandidate> candidates =
                matching.findEligiblePartners(field, request.flightDate(), Set.of());

        if (candidates.isEmpty()) {
            order.cancel(CancellationSource.SYSTEM, null, CancelReason.NO_PARTNER,
                    "Không tìm thấy đối tác đủ điều kiện phục vụ cho ngày bay đã chọn.", now);
            orders.save(order);
            writeOrderAudit(null, ActorType.SYSTEM, "ORDER_CANCELLED_NO_PARTNER", order,
                    "PENDING_PARTNER", "CANCELLED", "Không có đối tác phù hợp quanh vườn.", now);
            notifier.notifyUser(farmer, "ORDER_NO_PARTNER",
                    "Chưa tìm được đối tác bay phù hợp",
                    "Hợp đồng " + order.getOrderCode() + " đã hủy vì chưa có đối tác trống lịch quanh vườn. Vui lòng chọn ngày khác.",
                    "SERVICE_ORDER", order.getId(), now);
            return toOrderResponse(order, 0);
        }

        broadcastToCandidates(order, candidates, offerExpiresAt, now);
        writeOrderAudit(farmer, actorTypeOf(actor.role()), "ORDER_CREATED", order,
                null, "PENDING_PARTNER",
                "Đã báo đồng loạt cho " + candidates.size() + " đối tác phù hợp.", now);

        return toOrderResponse(order, candidates.size());
    }

    @Transactional(readOnly = true)
    public List<OrderDtos.OrderResponse> listMyOrders(Actor actor) {
        UUID uid = Objects.requireNonNull(actor.userId());
        List<ServiceOrder> list = actor.is(Role.PARTNER)
                ? orders.findByPartnerUserIdOrderByCreatedAtDesc(uid)
                : orders.findByFarmerIdOrderByCreatedAtDesc(uid);
        return list.stream()
                .map(o -> toOrderResponse(o, countCurrentRoundOffers(o)))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<OrderDtos.OrderResponse> listFarmerOrders(Actor actor) {
        UUID uid = Objects.requireNonNull(actor.userId());
        return orders.findByFarmerIdOrderByCreatedAtDesc(uid).stream()
                .map(o -> toOrderResponse(o, countCurrentRoundOffers(o)))
                .toList();
    }

    @Transactional(readOnly = true)
    public OrderDtos.OrderResponse getOrderDetail(Actor actor, UUID orderId) {
        ServiceOrder order = orders.findDetailById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderService::orderNotFound);
        UUID uid = Objects.requireNonNull(actor.userId());
        boolean isFarmer = order.getFarmer().getId().equals(uid);
        boolean isAssignedPartner = order.getPartner() != null && order.getPartner().getUserId().equals(uid);
        boolean hasOffer = offers.findFirstByOrderIdAndPartnerUserIdOrderByRoundNoDescOfferedAtDesc(orderId, uid).isPresent();
        if (!isFarmer && !isAssignedPartner && !hasOffer && !actor.is(Role.ADMIN)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không có quyền xem hợp đồng này.");
        }
        return toOrderResponse(order, countCurrentRoundOffers(order));
    }

    @Transactional(readOnly = true)
    public List<OrderDtos.PartnerOfferResponse> listPartnerOffers(Actor actor) {
        UUID partnerId = Objects.requireNonNull(actor.userId());
        Instant now = clock.instant();
        PartnerProfile partner = partners.findById(partnerId)
                .filter(p -> p.getDeletedAt() == null)
                .orElse(null);
        if (partner == null
                || partner.getVerificationStatus() != VerificationStatus.APPROVED
                || partner.getOperationalStatus() != OperationalStatus.ACTIVE) {
            return List.of();
        }

        BigDecimal dailyHours = config.getDecimal("DAILY_WORK_HOURS");
        return offers.findOpenOffersForPartner(partnerId, now).stream()
                .map(offer -> {
                    ServiceOrder order = offer.getOrder();
                    Field field = order.getField();
                    BigDecimal booked = orders.sumBookedAreaHaForPartnerOnDate(partnerId, order.getFlightDate());
                    if (booked == null) booked = BigDecimal.ZERO;
                    BigDecimal requiredCapacity = booked.add(order.getTotalAreaHa());
                    List<OrderDtos.EligibleDroneOption> droneOptions = drones
                            .findApprovedActiveDronesByPartnerUserId(partnerId).stream()
                            .filter(d -> matching.isDroneValidForOrder(d, order.getFlightDate(), requiredCapacity, dailyHours))
                            .map(OrderService::toDroneOption)
                            .toList();

                    return new OrderDtos.PartnerOfferResponse(
                            offer.getId(),
                            order.getId(),
                            order.getOrderCode(),
                            offer.getStatus(),
                            field != null ? field.getId() : null,
                            field != null ? field.getName() : "",
                            field != null ? field.getCropGroup() : null,
                            field != null ? field.getCropType() : null,
                            field != null && field.isDifficultTerrain(),
                            order.getTotalAreaHa(),
                            order.getServiceProvince(),
                            field != null ? field.getAddressText() : null,
                            order.getServiceLat(),
                            order.getServiceLng(),
                            order.getFlightDate(),
                            order.getPesticideNote(),
                            offer.getDistanceKm(),
                            offer.getEstimatedAmount(),
                            offer.getOfferedAt(),
                            offer.getExpiresAt(),
                            droneOptions
                    );
                })
                .toList();
    }

    @Transactional
    public OrderDtos.OrderResponse acceptOffer(Actor actor, UUID orderId, OrderDtos.AcceptOfferRequest request) {
        UUID partnerId = Objects.requireNonNull(actor.userId());
        Instant now = clock.instant();

        // Serialize concurrent capacity checks for this partner
        PartnerProfile partner = partners.lockById(partnerId)
                .filter(p -> p.getDeletedAt() == null)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "PARTNER_REQUIRED",
                        "Bạn cần đăng ký và được duyệt hồ sơ đối tác bay trước khi nhận đơn."));
        if (partner.getVerificationStatus() != VerificationStatus.APPROVED
                || partner.getOperationalStatus() != OperationalStatus.ACTIVE) {
            throw new ApiException(HttpStatus.FORBIDDEN, "PARTNER_NOT_ACTIVE",
                    "Hồ sơ đối tác của bạn chưa ở trạng thái ACTIVE.");
        }
        if (partner.isBookingSuspended(now)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "PARTNER_BOOKING_SUSPENDED",
                    "Tài khoản phi công của bạn đang bị tạm ngưng nhận đơn do vi phạm cam kết.");
        }

        MatchingOffer offer = offers.findFirstByOrderIdAndPartnerUserIdOrderByRoundNoDescOfferedAtDesc(orderId, partnerId)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "OFFER_NOT_FOUND",
                        "Hợp đồng này không nằm trong danh sách đơn được báo cho bạn."));

        if (offer.getStatus() == MatchingOfferStatus.CANCELLED) {
            throw new ApiException(HttpStatus.CONFLICT, "PARTNER_PREVIOUSLY_CANCELLED",
                    "Bạn đã hủy hợp đồng này trước đó nên không thể nhận lại.");
        }
        if (offer.getStatus() == MatchingOfferStatus.SUPERSEDED || offer.getStatus() == MatchingOfferStatus.ACCEPTED) {
            throw new ApiException(HttpStatus.CONFLICT, "ORDER_TAKEN",
                    "Đơn hàng đã có đối tác khác nhận.");
        }
        if (offer.getStatus() != MatchingOfferStatus.OFFERED || !now.isBefore(offer.getExpiresAt())) {
            throw new ApiException(HttpStatus.CONFLICT, "OFFER_EXPIRED",
                    "Lời mời nhận đơn đã hết hạn.");
        }

        ServiceOrder snapshot = orders.findDetailById(orderId).orElseThrow(OrderService::orderNotFound);
        if (PartnerMatchingService.isSamePersonByIdOrCccd(snapshot.getFarmer(), partner.getUser())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "SELF_ORDER_FORBIDDEN",
                    "Bạn không thể tự nhận đơn hàng do chính mình đặt.");
        }
        if (snapshot.getStatus() != OrderStatus.PENDING_PARTNER) {
            throw new ApiException(HttpStatus.CONFLICT, "ORDER_TAKEN",
                    "Đơn hàng đã có đối tác khác nhận.");
        }
        if (!matching.hasValidLicenseOnDate(partnerId, snapshot.getFlightDate())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "LICENSE_EXPIRED",
                    "Giấy phép điều khiển drone của bạn không còn hiệu lực vào ngày bay.");
        }

        Drone drone = drones.findByIdAndPartnerUserIdAndDeletedAtIsNull(request.droneId(), partnerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "DRONE_NOT_FOUND",
                        "Không tìm thấy thiết bị bay phù hợp thuộc sở hữu của bạn."));

        // #10 & #13: Kiểm tra đúng loại cây của vườn, năng suất theo cây, số ngày bay dự kiến & lịch chồng lấn nhiều ngày
        BigDecimal dailyHours = config.getDecimal("DAILY_WORK_HOURS");
        DroneCropType fieldCrop = PartnerMatchingService.resolveDroneCropType(snapshot.getField());
        int plannedDays = matching.computePlannedDays(drone, fieldCrop, snapshot.getTotalAreaHa(), dailyHours);
        BigDecimal bookedArea = matching.computeOverlappingBookedArea(partnerId, snapshot.getFlightDate(), plannedDays);
        BigDecimal requiredCapacity = bookedArea.add(snapshot.getTotalAreaHa());
        if (!matching.isDroneValidForOrder(drone, fieldCrop, snapshot.getFlightDate(), requiredCapacity, dailyHours)) {
            throw new ApiException(HttpStatus.CONFLICT, "CAPACITY_EXCEEDED",
                    "Drone chưa được duyệt cho loại cây này, giấy đăng ký hết hạn hoặc không còn đủ lịch trống.");
        }

        var quote = pricing.calculate(snapshot.getField(), partner, drone);
        int holdMinutes = config.getInt("QUOTE_HOLD_MINUTES");
        Instant holdExpiresAt = now.plus(holdMinutes, ChronoUnit.MINUTES);

        // Atomic conditional UPDATE (E3): guarantees only ONE partner wins even under simultaneous requests
        int claimed = orders.claimPendingOrder(
                orderId,
                partnerId,
                drone.getId(),
                quote.distanceKm(),
                quote.flyFee(),
                quote.travelFee(),
                quote.surcharge(),
                quote.quotedTotal(),
                quote.depositAmount(),
                quote.estimatedFlightKm(),
                plannedDays,
                now,
                holdExpiresAt,
                now
        );
        if (claimed == 0) {
            throw new ApiException(HttpStatus.CONFLICT, "ORDER_TAKEN",
                    "Đơn hàng đã có đối tác khác nhận.");
        }

        // Update offers atomically: winner -> ACCEPTED, all other OFFERED -> SUPERSEDED
        for (MatchingOffer o : offers.findByOrderIdOrderByDistanceKmAsc(orderId)) {
            if (o.getId().equals(offer.getId())) {
                o.markAccepted(now);
                offers.save(o);
            } else if (o.getStatus() == MatchingOfferStatus.OFFERED) {
                o.markSuperseded(now);
                offers.save(o);
            }
        }

        ServiceOrder updatedOrder = orders.findDetailById(orderId).orElseThrow(OrderService::orderNotFound);
        String contractSnapshot = buildContractSnapshot(updatedOrder, partner, drone, quote);
        String contractHash = MockPaymentGateway.sha256Hex(contractSnapshot);
        String contractNo = "HD-" + updatedOrder.getOrderCode() + "-R" + updatedOrder.getMatchingRoundNo();
        Contract contract = Contract.createForAcceptedOrder(
                contractNo,
                updatedOrder,
                partner.getUser(),
                CONTRACT_TEMPLATE_VERSION,
                contractSnapshot,
                contractHash,
                quote.quotedTotal(),
                holdExpiresAt,
                now
        );
        contracts.save(contract);

        writeOrderAudit(partner.getUser(), actorTypeOf(actor.role()), "ORDER_ACCEPTED_BY_PARTNER",
                updatedOrder, "PENDING_PARTNER", "AWAITING_DEPOSIT",
                "Đối tác " + partner.getDisplayName() + " đã nhận đơn với drone " + drone.getModelName(), now);

        notifier.notifyUser(updatedOrder.getFarmer(), "ORDER_PARTNER_ACCEPTED",
                "Đã có đối tác nhận hợp đồng " + updatedOrder.getOrderCode(),
                "Vui lòng xem báo giá tách dòng và đặt cọc 50% trong vòng " + holdMinutes + " phút để giữ lịch bay.",
                "SERVICE_ORDER", updatedOrder.getId(), now);

        return toOrderResponse(updatedOrder, countCurrentRoundOffers(updatedOrder));
    }

    @Transactional
    public OrderDtos.DepositCheckoutResponse confirmAndInitDeposit(Actor actor, UUID orderId,
                                                                     String clientIp, String userAgent) {
        UUID uid = Objects.requireNonNull(actor.userId());
        Instant now = clock.instant();
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderService::orderNotFound);

        if (!order.getFarmer().getId().equals(uid)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Chỉ chủ hợp đồng mới có thể xác nhận và đặt cọc.");
        }
        if (order.getStatus() != OrderStatus.AWAITING_DEPOSIT) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATUS",
                    "Hợp đồng hiện không ở trạng thái chờ đặt cọc.");
        }
        if (order.getHoldExpiresAt() != null && now.isAfter(order.getHoldExpiresAt())) {
            throw new ApiException(HttpStatus.CONFLICT, "HOLD_EXPIRED",
                    "Đã hết thời gian giữ chỗ 30 phút. Vui lòng tạo lại hợp đồng mới.");
        }

        Contract contract = contracts.findCurrentActiveByOrderId(orderId)
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "CONTRACT_NOT_FOUND",
                        "Không tìm thấy bản hợp đồng cho đơn hàng."));
        if (contract.getConfirmedAt() == null) {
            contract.confirmByFarmer(clientIp, userAgent, now);
            contracts.save(contract);
            order.confirmContract(now);
            orders.save(order);
        }

        // #4: Nếu đã đổi phi công và số tiền cọc thay đổi, hủy giao dịch cọc PENDING cũ để tạo giao dịch mới đúng số tiền
        Payment deposit = payments.findFirstByOrderIdAndTypeAndStatusOrderByCreatedAtDesc(
                        orderId, PaymentType.DEPOSIT, PaymentStatus.PENDING)
                .filter(existing -> {
                    if (existing.getAmount() != null && order.getDepositAmount() != null
                            && existing.getAmount().compareTo(order.getDepositAmount()) == 0) {
                        return true;
                    }
                    existing.markFailed(null, null, "Hủy giao dịch cọc cũ do số tiền cọc đã thay đổi.", now);
                    payments.save(existing);
                    return false;
                })
                .orElseGet(() -> {
                    Payment created = Payment.pendingDeposit(
                            order, order.getFarmer(), order.getDepositAmount(), paymentGateway.providerName(), now);
                    var checkout = paymentGateway.createDepositCheckout(created, order);
                    created.attachCheckout(checkout.gatewayRef(), checkout.checkoutUrl(), now);
                    return payments.save(created);
                });

        writeOrderAudit(order.getFarmer(), ActorType.FARMER, "ORDER_DEPOSIT_INITIATED",
                order, "AWAITING_DEPOSIT", "AWAITING_DEPOSIT",
                "Khách xác nhận hợp đồng và khởi tạo thanh toán cọc 50% (" + deposit.getAmount() + " VND).", now);

        return new OrderDtos.DepositCheckoutResponse(
                deposit.getId(),
                order.getId(),
                order.getOrderCode(),
                deposit.getAmount(),
                deposit.getProvider(),
                deposit.getGatewayRef(),
                deposit.getCheckoutUrl(),
                order.getHoldExpiresAt()
        );
    }

    /** #2: Khởi tạo hoặc lấy giao dịch thanh toán phần tiền còn thiếu (AWAITING_FINAL_PAYMENT). */
    @Transactional
    public OrderDtos.DepositCheckoutResponse initiateFinalPayment(Actor actor, UUID orderId) {
        UUID uid = Objects.requireNonNull(actor.userId());
        Instant now = clock.instant();
        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderService::orderNotFound);
        if (!order.getFarmer().getId().equals(uid) && !actor.is(Role.ADMIN)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chỉ chủ hợp đồng mới có thể thanh toán phần còn lại.");
        }
        if (order.getStatus() != OrderStatus.AWAITING_FINAL_PAYMENT) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATUS",
                    "Hợp đồng hiện không ở trạng thái chờ thanh toán phần còn lại.");
        }

        Payment finalPayment = payments.findFirstByOrderIdAndTypeAndStatusOrderByCreatedAtDesc(
                        orderId, PaymentType.FINAL, PaymentStatus.PENDING)
                .orElseGet(() -> {
                    BigDecimal remaining = order.getEarlySettlementFinalDue() != null
                            ? order.getEarlySettlementFinalDue()
                            : (order.getQuotedTotal() != null && order.getDepositAmount() != null
                                    ? order.getQuotedTotal().subtract(order.getDepositAmount())
                                    : BigDecimal.ZERO);
                    if (remaining.compareTo(BigDecimal.ZERO) <= 0) {
                        throw new ApiException(HttpStatus.CONFLICT, "NO_BALANCE_DUE",
                                "Đơn hàng không còn số tiền cần thanh toán.");
                    }
                    Payment created = new Payment(order, order.getFarmer(), PaymentType.FINAL,
                            remaining, paymentGateway.providerName(), PaymentStatus.PENDING,
                            "Thanh toán phần tiền còn lại của đơn " + order.getOrderCode(), now);
                    var checkout = paymentGateway.createDepositCheckout(created, order);
                    created.attachCheckout(checkout.gatewayRef(), checkout.checkoutUrl(), now);
                    return payments.save(created);
                });

        return new OrderDtos.DepositCheckoutResponse(
                finalPayment.getId(),
                order.getId(),
                order.getOrderCode(),
                finalPayment.getAmount(),
                finalPayment.getProvider(),
                finalPayment.getGatewayRef(),
                finalPayment.getCheckoutUrl(),
                null
        );
    }

    @Transactional
    public OrderDtos.WebhookResponse handlePaymentWebhook(String provider, String rawBody, String signatureHeader) {
        if (!paymentGateway.verifyWebhookSignature(rawBody, signatureHeader)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_WEBHOOK_SIGNATURE",
                    "Chữ ký webhook thanh toán không hợp lệ.");
        }

        String payloadHash = MockPaymentGateway.sha256Hex(rawBody);
        var existingByHash = payments.findByWebhookPayloadHash(payloadHash);
        if (existingByHash.isPresent()) {
            ServiceOrder existingOrder = existingByHash.get().getOrder();
            return new OrderDtos.WebhookResponse(false, true, "DUPLICATE_IGNORED",
                    existingOrder.getId(), existingOrder.getStatus());
        }

        JsonNode root;
        try {
            root = json.readTree(rawBody);
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEBHOOK_PAYLOAD",
                    "Nội dung webhook không phải JSON hợp lệ.");
        }

        UUID paymentId = parseUuid(root, "paymentId");
        String gatewayRef = root.path("gatewayRef").asText(null);
        String eventStatus = root.path("status").asText("PAID").toUpperCase();
        BigDecimal paidAmount;
        try {
            paidAmount = new BigDecimal(root.path("amount").asText(""));
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEBHOOK_AMOUNT",
                    "Số tiền trong webhook không hợp lệ.");
        }

        Payment payment = payments.findById(paymentId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND",
                        "Không tìm thấy giao dịch thanh toán."));
        ServiceOrder order = orders.lockById(payment.getOrder().getId())
                .orElseThrow(OrderService::orderNotFound);

        if (payment.getAmount().compareTo(paidAmount) != 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "AMOUNT_MISMATCH",
                    "Số tiền thanh toán không khớp với số tiền đặt cọc yêu cầu.");
        }

        Instant now = clock.instant();
        if (!"PAID".equals(eventStatus) && !"SUCCESS".equals(eventStatus)) {
            payment.markFailed(payloadHash, rawBody, "Gateway status: " + eventStatus, now);
            payments.save(payment);
            return new OrderDtos.WebhookResponse(true, false, "PAYMENT_FAILED", order.getId(), order.getStatus());
        }

        // Idempotency if already marked PAID through another payload
        if (payment.getStatus() == PaymentStatus.PAID) {
            return new OrderDtos.WebhookResponse(false, true, "ALREADY_PAID", order.getId(), order.getStatus());
        }

        // #2: Thanh toán phần còn lại (FINAL) cho đơn AWAITING_FINAL_PAYMENT (kết thúc sớm hoặc sau nghiệm thu)
        if (payment.getType() == PaymentType.FINAL) {
            if (order.getStatus() != OrderStatus.AWAITING_FINAL_PAYMENT) {
                throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATUS",
                        "Hợp đồng không ở trạng thái chờ thanh toán phần còn lại.");
            }
            payment.markPaid(gatewayRef, payloadHash, rawBody, now, now);
            payments.save(payment);

            order.completeFinalPayment(now);
            orders.save(order);

            // Giải tỏa khóa đặt đơn nếu khách vừa trả hết nợ
            User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
            if (farmer.isOrderBookingLocked()) {
                farmer.unlockOrderBooking(now);
                users.save(farmer);
            }

            // Chuyển các khoản thu nhập HELD của phi công sang RELEASED + cộng ví phi công & hoa hồng ví sàn
            if (walletService != null) {
                walletService.creditPlatformEscrow(payment.getAmount(), farmer, "SERVICE_ORDER", order.getId(),
                        "Khách thanh toán phần còn lại đơn " + order.getOrderCode(), now);
            }
            for (PartnerEarning earning : earnings.findByOrderId(order.getId())) {
                if (earning.getStatus() == PartnerEarningStatus.HELD) {
                    earning.release(now);
                    earnings.save(earning);
                    if (walletService != null) {
                        walletService.creditPartnerWallet(
                                earning.getPartner().getUserId(), earning.getNetAmount(),
                                WalletTxCategory.EARNING_RELEASE, null, "SERVICE_ORDER", order.getId(),
                                "Giải ngân thu nhập đơn " + order.getOrderCode(), now);
                        walletService.creditPlatformCommission(
                                earning.getCommissionAmount(), null, "SERVICE_ORDER", order.getId(),
                                "Hoa hồng sàn đơn " + order.getOrderCode(), now);
                    }
                }
            }

            writeOrderAudit(null, ActorType.SYSTEM, "ORDER_FINAL_PAYMENT_PAID", order,
                    "AWAITING_FINAL_PAYMENT", "COMPLETED",
                    "Đã nhận đủ phần tiền còn lại (" + payment.getAmount() + " VND); hoàn tất đơn hàng.", now);
            notifier.notifyUser(farmer, "ORDER_COMPLETED",
                    "Hoàn tất thanh toán đơn " + order.getOrderCode(),
                    "Cảm ơn bạn đã hoàn tất thanh toán " + payment.getAmount() + " VND. Đơn hàng đã hoàn thành.",
                    "SERVICE_ORDER", order.getId(), now);
            if (order.getPartner() != null) {
                notifier.notifyUser(order.getPartner().getUser(), "ORDER_COMPLETED",
                        "Đơn " + order.getOrderCode() + " đã quyết toán xong",
                        "Khách hàng đã thanh toán đủ phần còn lại. Thu nhập của bạn đã được giải ngân.",
                        "SERVICE_ORDER", order.getId(), now);
            }
            return new OrderDtos.WebhookResponse(true, false, "COMPLETED", order.getId(), order.getStatus());
        }

        // #5 & #6: Tiền cọc về sau khi đơn đã hủy (bất kể lý do) hoặc hết hạn giữ chỗ -> ghi nhận PAID & hoàn thật vào ví khách
        boolean cancelledOrExpired = order.getStatus() == OrderStatus.CANCELLED
                || (order.getStatus() == OrderStatus.AWAITING_DEPOSIT
                && order.getHoldExpiresAt() != null
                && now.isAfter(order.getHoldExpiresAt()));

        if (cancelledOrExpired) {
            if (order.getStatus() == OrderStatus.AWAITING_DEPOSIT) {
                order.cancel(CancellationSource.SYSTEM, null, CancelReason.HOLD_EXPIRED,
                        "Quá hạn giữ chỗ 30 phút trước khi webhook cọc về.", now);
                orders.save(order);
                voidActiveContract(order.getId(), "Hết hạn giữ chỗ 30 phút", now);
            }
            payment.markPaid(gatewayRef, payloadHash, rawBody, now, now);
            payments.save(payment);

            User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
            BigDecimal before = farmer.getWalletBalance();
            farmer.creditWallet(payment.getAmount(), now);
            users.save(farmer);
            if (walletService != null) {
                walletService.recordCustomerWalletCreditLedger(farmer, payment.getAmount(), before,
                        WalletTxCategory.ORDER_REFUND, "SERVICE_ORDER", order.getId(),
                        "Hoàn cọc đến muộn đơn " + order.getOrderCode(), now);
            }

            Payment refund = Payment.completedRefund(
                    order, farmer, payment.getAmount(), "WALLET",
                    "REF-LATE-" + payment.getId().toString().substring(0, 8).toUpperCase(),
                    "Hoàn tiền vào ví do thanh toán cọc đến muộn sau khi đơn đã hủy hoặc hết hạn giữ chỗ.",
                    now);
            payments.save(refund);

            writeOrderAudit(null, ActorType.SYSTEM, "DEPOSIT_LATE_REFUNDED", order,
                    "AWAITING_DEPOSIT", "CANCELLED",
                    "Webhook cọc đến muộn; đã cộng hoàn " + payment.getAmount() + " VND vào ví khách.", now);
            notifier.notifyUser(farmer, "DEPOSIT_LATE_REFUNDED",
                    "Đã hoàn tiền cọc vào ví",
                    "Hợp đồng " + order.getOrderCode() + " đã hủy hoặc quá hạn giữ chỗ. Hệ thống đã hoàn " + payment.getAmount() + " VND vào ví của bạn.",
                    "SERVICE_ORDER", order.getId(), now);
            return new OrderDtos.WebhookResponse(true, false, "LATE_PAYMENT_REFUNDED", order.getId(), order.getStatus());
        }

        if (order.getStatus() != OrderStatus.AWAITING_DEPOSIT) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_ORDER_STATUS",
                    "Hợp đồng không ở trạng thái chờ nhận cọc.");
        }

        payment.markPaid(gatewayRef, payloadHash, rawBody, now, now);
        payments.save(payment);

        if (walletService != null) {
            walletService.creditPlatformEscrow(payment.getAmount(), order.getFarmer(), "SERVICE_ORDER", order.getId(),
                    "Nhận tiền cọc 50% đơn " + order.getOrderCode(), now);
        }

        order.markScheduled(now, now);
        orders.save(order);

        writeOrderAudit(null, ActorType.SYSTEM, "ORDER_SCHEDULED", order,
                "AWAITING_DEPOSIT", "SCHEDULED",
                "Đã xác nhận cọc 50% (" + payment.getAmount() + " VND); khóa lịch bay và mở SĐT hai bên.", now);

        notifier.notifyUser(order.getFarmer(), "ORDER_SCHEDULED",
                "Hợp đồng " + order.getOrderCode() + " đã lên lịch!",
                "Đã nhận cọc 50%. Số điện thoại đối tác đã được mở để hai bên liên hệ phối hợp.",
                "SERVICE_ORDER", order.getId(), now);
        if (order.getPartner() != null) {
            notifier.notifyUser(order.getPartner().getUser(), "ORDER_SCHEDULED",
                    "Hợp đồng " + order.getOrderCode() + " đã chốt cọc!",
                    "Khách hàng đã thanh toán cọc 50%. Lịch bay đã được khóa và mở số điện thoại liên hệ.",
                    "SERVICE_ORDER", order.getId(), now);
        }

        return new OrderDtos.WebhookResponse(true, false, "SCHEDULED", order.getId(), order.getStatus());
    }

    @Transactional
    public OrderDtos.WebhookResponse completeMockDeposit(Actor actor, UUID paymentId) {
        if (!(paymentGateway instanceof MockPaymentGateway mockGateway)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MOCK_DISABLED",
                    "Mock thanh toán chỉ khả dụng khi PAYMENT_PROVIDER=mock.");
        }
        Payment payment = payments.findById(Objects.requireNonNull(paymentId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND",
                        "Không tìm thấy giao dịch thanh toán."));
        ServiceOrder order = orders.findDetailById(payment.getOrder().getId())
                .orElseThrow(OrderService::orderNotFound);

        UUID uid = Objects.requireNonNull(actor.userId());
        boolean isOwner = order.getFarmer().getId().equals(uid);
        if (!isOwner && !actor.is(Role.ADMIN)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chỉ chủ hợp đồng hoặc quản trị viên mới có thể giả lập hoàn tất giao dịch này.");
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("paymentId", payment.getId().toString());
        body.put("orderId", order.getId().toString());
        body.put("gatewayRef", payment.getGatewayRef() != null ? payment.getGatewayRef() : "MOCK-" + payment.getId());
        body.put("amount", payment.getAmount().longValueExact());
        body.put("status", "PAID");

        try {
            String rawBody = json.writeValueAsString(body);
            String sig = mockGateway.sign(rawBody);
            return handlePaymentWebhook(mockGateway.providerName(), rawBody, sig);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "MOCK_WEBHOOK_ERROR",
                    "Không thể tạo payload giả lập webhook.");
        }
    }

    @Transactional
    public OrderDtos.OrderResponse cancelOrder(Actor actor, UUID orderId, OrderDtos.CancelOrderRequest request) {
        UUID uid = Objects.requireNonNull(actor.userId());
        Instant now = clock.instant();
        String reasonNote = request != null && request.reason() != null && !request.reason().isBlank()
                ? request.reason().strip()
                : null;

        ServiceOrder order = orders.lockById(Objects.requireNonNull(orderId))
                .orElseThrow(OrderService::orderNotFound);

        boolean isFarmer = order.getFarmer().getId().equals(uid);
        boolean isPartner = order.getPartner() != null && order.getPartner().getUserId().equals(uid);
        if (!isFarmer && !isPartner) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Bạn không có quyền hủy hợp đồng này.");
        }

        if (isFarmer) {
            return handleCustomerCancel(order, reasonNote, now);
        }
        return handlePartnerCancel(order, reasonNote, now);
    }

    private OrderDtos.OrderResponse handleCustomerCancel(ServiceOrder order, String reasonNote, Instant now) {
        OrderStatus prevStatus = order.getStatus();
        if (prevStatus != OrderStatus.PENDING_PARTNER
                && prevStatus != OrderStatus.AWAITING_DEPOSIT
                && prevStatus != OrderStatus.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "CANNOT_CANCEL",
                    "Không thể hủy hợp đồng ở trạng thái hiện tại.");
        }

        if (prevStatus == OrderStatus.PENDING_PARTNER || prevStatus == OrderStatus.AWAITING_DEPOSIT) {
            for (MatchingOffer o : offers.findByOrderIdOrderByDistanceKmAsc(order.getId())) {
                if (o.getStatus() == MatchingOfferStatus.OFFERED) {
                    o.markWithdrawn(now);
                    offers.save(o);
                } else if (o.getStatus() == MatchingOfferStatus.ACCEPTED) {
                    o.markCancelled(now);
                    offers.save(o);
                }
            }
            voidActiveContract(order.getId(), "Khách hàng hủy trước khi đặt cọc", now);
            order.cancel(CancellationSource.FARMER, order.getFarmer(), CancelReason.CUSTOMER_CANCEL, reasonNote, now);
            orders.save(order);
            writeOrderAudit(order.getFarmer(), ActorType.FARMER, "ORDER_CANCELLED_BY_CUSTOMER",
                    order, prevStatus.name(), "CANCELLED", "Hủy trước khi cọc, không phát sinh phí.", now);
            return toOrderResponse(order, countCurrentRoundOffers(order));
        }

        // Scheduled (deposit already paid): apply 24h free cancel rule (E5)
        int freeCancelHours = config.getInt("FREE_CANCEL_HOURS");
        Instant depositPaidAt = order.getDepositPaidAt() != null ? order.getDepositPaidAt() : now;
        boolean withinFreeWindow = !now.isAfter(depositPaidAt.plus(freeCancelHours, ChronoUnit.HOURS));
        BigDecimal depositAmount = order.getDepositAmount() != null ? order.getDepositAmount() : BigDecimal.ZERO;

        if (withinFreeWindow) {
            if (depositAmount.compareTo(BigDecimal.ZERO) > 0) {
                // #6: Cộng thật tiền hoàn cọc vào ví khách hàng
                User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
                BigDecimal before = farmer.getWalletBalance();
                farmer.creditWallet(depositAmount, now);
                users.save(farmer);
                if (walletService != null) {
                    walletService.recordCustomerWalletCreditLedger(farmer, depositAmount, before,
                            WalletTxCategory.ORDER_REFUND, "SERVICE_ORDER", order.getId(),
                            "Hoàn 100% cọc do hủy trong " + freeCancelHours + " giờ đơn " + order.getOrderCode(), now);
                }
                payments.save(Payment.completedRefund(
                        order, farmer, depositAmount, "WALLET",
                        "REF-CC-" + order.getOrderCode(),
                        "Hoàn 100% tiền cọc vào ví do khách hủy trong vòng " + freeCancelHours + " giờ kể từ khi cọc.",
                        now));
            }
            voidActiveContract(order.getId(), "Khách hủy miễn phí trong 24 giờ", now);
            order.cancel(CancellationSource.FARMER, order.getFarmer(), CancelReason.CUSTOMER_CANCEL, reasonNote, now);
            orders.save(order);
            writeOrderAudit(order.getFarmer(), ActorType.FARMER, "ORDER_CANCELLED_FREE_REFUND",
                    order, "SCHEDULED", "CANCELLED", "Hoàn 100% tiền cọc (" + depositAmount + " VND).", now);
            if (order.getPartner() != null) {
                notifier.notifyUser(order.getPartner().getUser(), "ORDER_CANCELLED",
                        "Khách đã hủy hợp đồng " + order.getOrderCode(),
                        "Khách hủy trong thời hạn miễn phí 24 giờ. Sức chứa ngày bay của bạn đã được giải phóng.",
                        "SERVICE_ORDER", order.getId(), now);
            }
        } else {
            BigDecimal commissionRate = (order.getPartner() != null && order.getPartner().getCommissionRateOverride() != null)
                    ? order.getPartner().getCommissionRateOverride()
                    : config.getDecimal("COMMISSION_RATE");
            BigDecimal commission = depositAmount.multiply(commissionRate).setScale(0, RoundingMode.HALF_UP);
            BigDecimal netPartner = depositAmount.subtract(commission).max(BigDecimal.ZERO);

            if (order.getPartner() != null && depositAmount.compareTo(BigDecimal.ZERO) > 0) {
                earnings.save(new PartnerEarning(
                        order, order.getPartner(), depositAmount, commission, netPartner,
                        PartnerEarningStatus.HELD,
                        "Khách hủy sau 24 giờ kể từ khi cọc; đối tác nhận tiền cọc trừ hoa hồng.",
                        now));
            }
            voidActiveContract(order.getId(), "Khách hủy muộn sau 24 giờ (mất cọc)", now);
            order.cancel(CancellationSource.FARMER, order.getFarmer(), CancelReason.CUSTOMER_CANCEL, reasonNote, now);
            orders.save(order);
            writeOrderAudit(order.getFarmer(), ActorType.FARMER, "ORDER_CANCELLED_FORFEIT_DEPOSIT",
                    order, "SCHEDULED", "CANCELLED",
                    "Mất cọc " + depositAmount + " VND; hoa hồng " + commission + " VND; đối tác hưởng " + netPartner + " VND.",
                    now);
            if (order.getPartner() != null) {
                notifier.notifyUser(order.getPartner().getUser(), "ORDER_CANCELLED_WITH_COMPENSATION",
                        "Khách hủy muộn hợp đồng " + order.getOrderCode(),
                        "Khách hủy sau 24 giờ. Đã ghi nhận khoản bù đắp " + netPartner + " VND (đã trừ hoa hồng).",
                        "SERVICE_ORDER", order.getId(), now);
            }
        }

        return toOrderResponse(order, countCurrentRoundOffers(order));
    }

    private OrderDtos.OrderResponse handlePartnerCancel(ServiceOrder order, String reasonNote, Instant now) {
        OrderStatus prevStatus = order.getStatus();
        if (prevStatus != OrderStatus.AWAITING_DEPOSIT && prevStatus != OrderStatus.SCHEDULED) {
            throw new ApiException(HttpStatus.CONFLICT, "CANNOT_CANCEL",
                    "Không thể hủy hợp đồng ở trạng thái hiện tại.");
        }

        PartnerProfile cancellingPartner = order.getPartner();
        cancellingPartner.incrementViolationCount(now);
        partners.save(cancellingPartner);

        // User note #1: mark ACCEPTED offer as CANCELLED to free uk_matching_offers_one_accepted
        offers.findFirstByOrderIdAndPartnerUserIdOrderByRoundNoDescOfferedAtDesc(order.getId(), cancellingPartner.getUserId())
                .ifPresent(o -> {
                    o.markCancelled(now);
                    offers.save(o);
                });

        voidActiveContract(order.getId(), "Đối tác hủy hợp đồng", now);

        // #4: Hủy giao dịch cọc PENDING cũ nếu phi công hủy ở bước AWAITING_DEPOSIT
        payments.findFirstByOrderIdAndTypeAndStatusOrderByCreatedAtDesc(
                        order.getId(), PaymentType.DEPOSIT, PaymentStatus.PENDING)
                .ifPresent(stale -> {
                    stale.markFailed(null, null, "Hủy giao dịch cọc do đối tác hủy hợp đồng.", now);
                    payments.save(stale);
                });

        // #6: Nếu đã thanh toán cọc, hoàn 100% tiền cọc trực tiếp vào ví khách hàng
        if (prevStatus == OrderStatus.SCHEDULED && order.getDepositAmount() != null
                && order.getDepositAmount().compareTo(BigDecimal.ZERO) > 0) {
            User farmer = users.lockById(order.getFarmer().getId()).orElse(order.getFarmer());
            BigDecimal before = farmer.getWalletBalance();
            farmer.creditWallet(order.getDepositAmount(), now);
            users.save(farmer);
            if (walletService != null) {
                walletService.recordCustomerWalletCreditLedger(farmer, order.getDepositAmount(), before,
                        WalletTxCategory.ORDER_REFUND, "SERVICE_ORDER", order.getId(),
                        "Hoàn 100% cọc do phi công hủy đơn " + order.getOrderCode(), now);
            }
            payments.save(Payment.completedRefund(
                    order, farmer, order.getDepositAmount(), "WALLET",
                    "REF-PC-" + order.getOrderCode(),
                    "Hoàn 100% tiền cọc vào ví do đối tác hủy hợp đồng.",
                    now));
        }

        LocalDate today = LocalDate.ofInstant(now, GardenService.VN_ZONE);
        int minLeadDays = config.getInt("MIN_LEAD_DAYS");
        long daysLeft = ChronoUnit.DAYS.between(today, order.getFlightDate());

        if (daysLeft >= minLeadDays) {
            int offerTimeoutHours = config.getInt("OFFER_TIMEOUT_HOURS");
            Instant newExpiry = now.plus(offerTimeoutHours, ChronoUnit.HOURS);

            // Exclude all partners who previously cancelled this order (including current cancelling partner)
            Set<UUID> excludedIds = new HashSet<>(offers.findCancelledPartnerIdsByOrderId(order.getId()));
            excludedIds.add(cancellingPartner.getUserId());

            order.reopenForRebroadcast(newExpiry, now);
            orders.save(order);

            List<PartnerMatchingService.EligibleCandidate> candidates =
                    matching.findEligiblePartners(order.getField(), order.getFlightDate(), excludedIds);

            if (candidates.isEmpty()) {
                order.cancel(CancellationSource.SYSTEM, null, CancelReason.NO_PARTNER,
                        "Đối tác hủy và không còn đối tác thay thế phù hợp.", now);
                orders.save(order);
                writeOrderAudit(cancellingPartner.getUser(), ActorType.PARTNER, "ORDER_CANCELLED_BY_PARTNER",
                        order, prevStatus.name(), "CANCELLED",
                        "Đối tác hủy (vi phạm #" + cancellingPartner.getViolationCount() + "), không còn đối tác thay thế.", now);
                notifier.notifyUser(order.getFarmer(), "ORDER_PARTNER_CANCELLED",
                        "Đối tác đã hủy hợp đồng " + order.getOrderCode(),
                        "Đã hoàn 100% tiền cọc (nếu đã thanh toán). Hiện chưa còn đối tác khác phù hợp cho ngày bay.",
                        "SERVICE_ORDER", order.getId(), now);
            } else {
                broadcastToCandidates(order, candidates, newExpiry, now);
                writeOrderAudit(cancellingPartner.getUser(), ActorType.PARTNER, "ORDER_REBROADCAST_AFTER_PARTNER_CANCEL",
                        order, prevStatus.name(), "PENDING_PARTNER",
                        "Đối tác hủy (vi phạm #" + cancellingPartner.getViolationCount()
                                + "); đã báo lại cho " + candidates.size() + " đối tác khác.", now);
                notifier.notifyUser(order.getFarmer(), "ORDER_PARTNER_CANCELLED_REBROADCAST",
                        "Đang tìm đối tác thay thế cho " + order.getOrderCode(),
                        "Đối tác cũ đã hủy (đã hoàn cọc nếu đã đóng). Hệ thống đang báo lại cho " + candidates.size() + " đối tác khác.",
                        "SERVICE_ORDER", order.getId(), now);
            }
        } else {
            order.cancel(CancellationSource.PARTNER, cancellingPartner.getUser(), CancelReason.PARTNER_CANCEL,
                    reasonNote, now);
            orders.save(order);
            writeOrderAudit(cancellingPartner.getUser(), ActorType.PARTNER, "ORDER_CANCELLED_BY_PARTNER",
                    order, prevStatus.name(), "CANCELLED",
                    "Đối tác hủy khi còn < " + minLeadDays + " ngày (vi phạm #" + cancellingPartner.getViolationCount() + ").", now);
            notifier.notifyUser(order.getFarmer(), "ORDER_PARTNER_CANCELLED",
                    "Đối tác đã hủy hợp đồng " + order.getOrderCode(),
                    "Đã hoàn 100% tiền cọc. Vì còn dưới " + minLeadDays + " ngày nên không thể tự động báo lại.",
                    "SERVICE_ORDER", order.getId(), now);
        }

        return toOrderResponse(order, countCurrentRoundOffers(order));
    }

    private void broadcastToCandidates(ServiceOrder order,
                                       List<PartnerMatchingService.EligibleCandidate> candidates,
                                       Instant expiresAt, Instant now) {
        short rank = 1;
        for (var candidate : candidates) {
            MatchingOffer offer = MatchingOffer.broadcastOffer(
                    order,
                    candidate.partner(),
                    order.getMatchingRoundNo(),
                    rank++,
                    candidate.distanceKm(),
                    candidate.estimatedEarning(),
                    now,
                    expiresAt
            );
            offers.save(offer);
            notifier.notifyUser(
                    candidate.partner().getUser(),
                    "MATCHING_OFFER",
                    "Có hợp đồng bay mới gần bạn!",
                    "Mã " + order.getOrderCode() + " • " + order.getTotalAreaHa() + " ha • Ngày bay "
                            + order.getFlightDate() + " • Thu nhập dự kiến " + candidate.estimatedEarning() + " VND.",
                    "SERVICE_ORDER",
                    order.getId(),
                    now
            );
        }
    }

    private void assertNoFlyZoneClear(Field field, LocalDate flightDate) {
        List<GeoPolygonMath.Point> fieldPoly = GeoPolygonMath.parsePolygonVertices(json, field.getBoundaryGeojson());
        for (NoFlyZone zone : noFlyZones.findByActiveTrueAndDeletedAtIsNull()) {
            if (!zone.isEffectiveOn(flightDate)) {
                continue;
            }
            List<GeoPolygonMath.Point> zonePoly = GeoPolygonMath.parsePolygonVertices(json, zone.getGeometryGeojson());
            if (GeoPolygonMath.polygonsIntersect(fieldPoly, zonePoly)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "NO_FLY_ON_DATE",
                        "Thửa ruộng nằm trong vùng cấm bay \"" + zone.getName()
                                + "\" có hiệu lực vào ngày " + flightDate + ". Vui lòng chọn ngày khác.");
            }
        }
    }

    private void voidActiveContract(UUID orderId, String reason, Instant now) {
        contracts.findCurrentActiveByOrderId(orderId).ifPresent(c -> {
            c.voidContract(reason, now);
            contracts.save(c);
        });
    }

    private void writeOrderAudit(User actor, ActorType actorType, String action, ServiceOrder order,
                                 String fromStatus, String toStatus, String note, Instant now) {
        String oldData = fromStatus == null ? null : "{\"status\":\"" + fromStatus + "\"}";
        String newData = "{\"status\":\"" + toStatus + "\"}";
        auditLogs.save(new AuditLog(actor, actorType, action, "SERVICE_ORDER", order.getId(),
                oldData, newData, note, null, now));
    }

    private int countCurrentRoundOffers(ServiceOrder order) {
        short round = order.getMatchingRoundNo();
        return (int) offers.findByOrderIdOrderByDistanceKmAsc(order.getId()).stream()
                .filter(o -> o.getRoundNo() != null && o.getRoundNo() == round)
                .count();
    }

    private OrderDtos.OrderResponse toOrderResponse(ServiceOrder order, int offerCount) {
        boolean phonesUnlocked = PHONE_UNLOCKED_STATUSES.contains(order.getStatus());
        Field field = order.getField();
        PartnerProfile partner = order.getPartner();
        Drone drone = order.getDrone();

        OrderDtos.OrderPricingBreakdown pricingDto = order.getQuotedTotal() == null ? null :
                new OrderDtos.OrderPricingBreakdown(
                        order.getDistanceKm(),
                        order.getFlyFee(),
                        order.getTravelFee(),
                        order.getSurcharge(),
                        order.getQuotedTotal(),
                        order.getDepositAmount(),
                        order.getEstimatedFlightKm()
                );

        OrderDtos.ContractSummary contractDto = contracts.findCurrentActiveByOrderId(order.getId())
                .map(c -> new OrderDtos.ContractSummary(
                        c.getId(), c.getContractNo(), c.getStatus(),
                        c.getContentSnapshot(), c.getContentHash(), c.getTotalAmount(),
                        c.getPartnerSignedAt(), c.getFarmerSignedAt(), c.getConfirmedAt(), c.getExpiresAt()))
                .orElse(null);

        List<OrderDtos.PaymentSummary> paymentDtos = payments.findByOrderIdOrderByCreatedAtDesc(order.getId()).stream()
                .map(p -> new OrderDtos.PaymentSummary(
                        p.getId(), p.getType(), p.getAmount(), p.getProvider(),
                        p.getGatewayRef(), p.getCheckoutUrl(), p.getStatus(),
                        p.getPaidAt(), p.getNote(), p.getCreatedAt()))
                .toList();

        return new OrderDtos.OrderResponse(
                order.getId(),
                order.getOrderCode(),
                order.getStatus(),
                order.getCancelReason(),
                order.getCancellationSource(),
                order.getCancellationReason(),
                order.getFarmer().getId(),
                order.getFarmer().getFullName(),
                phonesUnlocked ? order.getFarmer().getPhone() : null,
                field != null ? field.getId() : null,
                field != null ? field.getName() : null,
                field != null ? field.getCropGroup() : null,
                field != null ? field.getCropType() : null,
                field != null && field.isDifficultTerrain(),
                order.getTotalAreaHa(),
                order.getServiceProvince(),
                field != null ? field.getAddressText() : null,
                order.getServiceLat(),
                order.getServiceLng(),
                order.getFlightDate(),
                order.getPesticideNote(),
                partner != null ? partner.getUserId() : null,
                partner != null ? partner.getDisplayName() : null,
                phonesUnlocked && partner != null ? partner.getContactPhone() : null,
                drone != null ? drone.getId() : null,
                drone != null ? drone.getModelName() : null,
                drone != null ? drone.getSerialNumber() : null,
                order.getMatchingRoundNo(),
                offerCount,
                pricingDto,
                contractDto,
                paymentDtos,
                phonesUnlocked,
                order.getOfferExpiresAt(),
                order.getHoldExpiresAt(),
                order.getDepositPaidAt(),
                order.getContractConfirmedAt(),
                order.getMatchedAt(),
                order.getCancelledAt(),
                order.getCreatedAt(),
                order.getUpdatedAt()
        );
    }

    private static OrderDtos.EligibleDroneOption toDroneOption(Drone d) {
        return new OrderDtos.EligibleDroneOption(
                d.getId(), d.getBrand(), d.getModelName(), d.getSerialNumber(),
                d.getTankCapacityL(), d.getSwathWidthM(), d.getProductivityHaPerHour());
    }

    private static String buildContractSnapshot(ServiceOrder order, PartnerProfile partner, Drone drone,
                                                OrderPricingService.PricingQuote quote) {
        return "HOP DONG DICH VU PHUN THUOC BANG DRONE\n"
                + "Ma hop dong: " + order.getOrderCode() + "\n"
                + "Khach hang: " + (order.getFarmer().getFullName() != null ? order.getFarmer().getFullName() : order.getFarmer().getId()) + "\n"
                + "Doi tac bay: " + partner.getDisplayName() + "\n"
                + "Drone: " + drone.getBrand() + " " + drone.getModelName() + " (" + drone.getSerialNumber() + ")\n"
                + "Ngay bay: " + order.getFlightDate() + "\n"
                + "Dien tich do ranh: " + order.getTotalAreaHa() + " ha\n"
                + "Phi bay: " + quote.flyFee() + " VND\n"
                + "Phi di chuyen (" + quote.distanceKm() + " km): " + quote.travelFee() + " VND\n"
                + "Phu phi dia hinh kho: " + quote.surcharge() + " VND\n"
                + "Tong gia tri hop dong: " + quote.quotedTotal() + " VND\n"
                + "Tien coc 50%: " + quote.depositAmount() + " VND\n"
                + "Chinh sach huy: Khach huy trong 24h sau coc hoan 100%; sau 24h mat coc 50%.\n";
    }

    private static String generateOrderCode(Instant now) {
        String shortId = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        return "AGD-" + shortId;
    }

    private static UUID parseUuid(JsonNode node, String field) {
        String raw = node.path(field).asText("");
        try {
            return UUID.fromString(raw);
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEBHOOK_PAYLOAD",
                    "Thiếu hoặc sai định dạng " + field + ".");
        }
    }

    private static ActorType actorTypeOf(Role role) {
        return switch (role) {
            case ADMIN -> ActorType.ADMIN;
            case PARTNER -> ActorType.PARTNER;
            case PILOT -> ActorType.PILOT;
            default -> ActorType.FARMER;
        };
    }

    private static ApiException orderNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Không tìm thấy hợp đồng.");
    }
}
