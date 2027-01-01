package com.droneapp.flow;

import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.farm.repository.FieldRepository;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.farm.service.GardenService;
import com.droneapp.module.farm.service.GeoPolygonMath;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.SystemSetting;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.SystemSettingRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.JwtUserProvisioningService;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.order.controller.OrderController;
import com.droneapp.module.order.controller.PartnerOrderController;
import com.droneapp.module.order.entity.MatchingOffer;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.MatchingOfferStatus;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.repository.MatchingOfferRepository;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.order.service.OrderLifecycleScheduler;
import com.droneapp.module.order.service.OrderPricingService;
import com.droneapp.module.order.service.OrderService;
import com.droneapp.module.order.service.PartnerMatchingService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.LicenseClass;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.payment.controller.MockPaymentController;
import com.droneapp.module.payment.controller.PaymentWebhookController;
import com.droneapp.module.payment.entity.Contract;
import com.droneapp.module.payment.entity.PartnerEarning;
import com.droneapp.module.payment.entity.Payment;
import com.droneapp.module.payment.enums.ContractStatus;
import com.droneapp.module.payment.enums.PaymentStatus;
import com.droneapp.module.payment.enums.PaymentType;
import com.droneapp.module.payment.repository.ContractRepository;
import com.droneapp.module.payment.repository.PartnerEarningRepository;
import com.droneapp.module.payment.repository.PaymentRepository;
import com.droneapp.module.payment.service.MockPaymentGateway;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.config.CorsProperties;
import com.droneapp.shared.config.DeviceJwtConverter;
import com.droneapp.shared.config.ExpoPushProperties;
import com.droneapp.shared.config.PaymentProperties;
import com.droneapp.shared.config.SecurityErrorHandler;
import com.droneapp.shared.config.TestSecurityFilterChainFactory;
import com.droneapp.shared.exception.ApiExceptionHandler;
import com.droneapp.support.TestClock;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SuppressWarnings("null")
class OrderMatchingFlowIntegrationTest {
    private static final String TEST_WEBHOOK_SECRET = "test-hmac-secret-flow3";
    private static final String FIELD_POLYGON = """
            {"type":"Polygon","coordinates":[[
              [105.740000, 10.040000],
              [105.742000, 10.040000],
              [105.742000, 10.042000],
              [105.740000, 10.042000],
              [105.740000, 10.040000]
            ]]}
            """;
    private static final String NFZ_POLYGON = """
            {"type":"Polygon","coordinates":[[
              [105.740500, 10.040500],
              [105.743000, 10.040500],
              [105.743000, 10.043000],
              [105.740500, 10.043000],
              [105.740500, 10.040500]
            ]]}
            """;

    private InMemoryStore store;
    private TestClock clock;
    private ObjectMapper mapper;
    private MockPaymentGateway gateway;
    private OrderLifecycleScheduler scheduler;
    private MockMvc mvc;
    private AnnotationConfigWebApplicationContext context;

    private User admin;
    private User farmer;
    private User outsider;
    private User partnerUser1;
    private User partnerUser2;
    private PartnerProfile partner1;
    private PartnerProfile partner2;
    private Drone drone1;
    private Drone drone2;
    private Field approvedField;
    private Field draftField;
    private LocalDate validFlightDate;

    @BeforeEach
    void setUp() {
        store = new InMemoryStore();
        clock = new TestClock();
        mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        gateway = new MockPaymentGateway(new PaymentProperties("mock", TEST_WEBHOOK_SECRET, "https://sandbox.agridrone.vn/pay"));

        Instant now = clock.instant();
        validFlightDate = LocalDate.ofInstant(now, GardenService.VN_ZONE).plusDays(10);

        admin = new User(UUID.randomUUID(), Role.ADMIN, "Admin", "+84900000001", "admin@agridrone.vn", now);
        farmer = new User(UUID.randomUUID(), Role.FARMER, "Nguyễn Nông Dân", "+84901111111", "farmer@agridrone.vn", now);
        farmer.approveKyc(admin, "OK", now);
        outsider = new User(UUID.randomUUID(), Role.FARMER, "Người Ngoài", "+84902222222", "outsider@agridrone.vn", now);
        outsider.approveKyc(admin, "OK", now);

        partnerUser1 = new User(UUID.randomUUID(), Role.PARTNER, "Đối tác 1", "+84903333333", "p1@agridrone.vn", now);
        partnerUser1.approveKyc(admin, "OK", now);
        partnerUser2 = new User(UUID.randomUUID(), Role.PARTNER, "Đối tác 2", "+84904444444", "p2@agridrone.vn", now);
        partnerUser2.approveKyc(admin, "OK", now);

        store.users.put(admin.getId(), admin);
        store.users.put(farmer.getId(), farmer);
        store.users.put(outsider.getId(), outsider);
        store.users.put(partnerUser1.getId(), partnerUser1);
        store.users.put(partnerUser2.getId(), partnerUser2);

        Farm farm = new Farm(farmer, "Nông trại Cần Thơ", "Cần Thơ", "Ô Môn", null, now);
        approvedField = createField(farm, "F-01", "Ruộng Lúa A", CropGroup.RICE, new BigDecimal("2.0000"), true, true, now);
        draftField = createField(farm, "F-02", "Ruộng Nháp", CropGroup.RICE, new BigDecimal("1.0000"), false, false, now);
        store.fields.put(approvedField.getId(), approvedField);
        store.fields.put(draftField.getId(), draftField);

        // Partner 1 is closer (~2 km), Partner 2 is farther (~8 km -> billable travel fee!)
        partner1 = createApprovedPartner(partnerUser1, "Bay Nhanh 1", "+84903333333", 10.055000, 105.741000, now);
        partner2 = createApprovedPartner(partnerUser2, "Bay Nhanh 2", "+84904444444", 10.112000, 105.741000, now);
        store.partners.put(partner1.getUserId(), partner1);
        store.partners.put(partner2.getUserId(), partner2);

        store.documents.add(createApprovedLicense(partner1, "LIC-001", validFlightDate.plusDays(60), now));
        store.documents.add(createApprovedLicense(partner2, "LIC-002", validFlightDate.plusDays(60), now));

        drone1 = createApprovedDrone(partner1, "DJI", "T40", "SN-T40-001", validFlightDate.plusDays(60), now);
        drone2 = createApprovedDrone(partner2, "DJI", "T50", "SN-T50-002", validFlightDate.plusDays(60), now);
        store.drones.put(drone1.getId(), drone1);
        store.drones.put(drone2.getId(), drone2);

        TestContextHolder.store = store;
        TestContextHolder.clock = clock;
        TestContextHolder.mapper = mapper;
        TestContextHolder.gateway = gateway;

        context = new AnnotationConfigWebApplicationContext();
        context.setServletContext(new MockServletContext());
        context.register(TestFlow3Config.class);
        context.refresh();
        scheduler = context.getBean(OrderLifecycleScheduler.class);
        mvc = MockMvcBuilders.webAppContextSetup(context)
                .apply(springSecurity())
                .build();
    }

    @AfterEach
    void tearDown() {
        if (context != null) {
            context.close();
        }
    }

    @Test
    void happyPath_createBroadcastAcceptConfirmDepositWebhookUnlocksPhones() throws Exception {
        // 1. Farmer creates order
        MvcResult createRes = mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s","pesticideNote":"Phun thuốc trừ sâu sinh học"}
                                """.formatted(approvedField.getId(), validFlightDate)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_PARTNER"))
                .andExpect(jsonPath("$.offeredPartnerCount").value(2))
                .andExpect(jsonPath("$.phonesUnlocked").value(false))
                .andExpect(jsonPath("$.farmerPhone").doesNotExist())
                .andExpect(jsonPath("$.partnerPhone").doesNotExist())
                .andReturn();

        UUID orderId = UUID.fromString(readJson(createRes).path("id").asText());

        // Both partners see open offer
        mvc.perform(get("/api/v1/partner/offers").header("Authorization", bearer(partnerUser1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].orderId").value(orderId.toString()))
                .andExpect(jsonPath("$[0].eligibleDrones.length()").value(1));

        // 2. Partner 2 accepts (distance ~8 km > 5 km free -> travel fee > 0, difficultTerrain=true -> surcharge 20%)
        MvcResult acceptRes = mvc.perform(post("/api/v1/partner/offers/{orderId}/accept", orderId)
                        .header("Authorization", bearer(partnerUser2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"droneId":"%s"}
                                """.formatted(drone2.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AWAITING_DEPOSIT"))
                .andExpect(jsonPath("$.partnerId").value(partnerUser2.getId().toString()))
                .andExpect(jsonPath("$.phonesUnlocked").value(false))
                .andExpect(jsonPath("$.partnerPhone").doesNotExist())
                .andExpect(jsonPath("$.pricing.flyFee").value(500000))
                .andExpect(jsonPath("$.pricing.surcharge").value(100000))
                .andExpect(jsonPath("$.contract.status").value("PARTIALLY_SIGNED"))
                .andReturn();

        JsonNode acceptedJson = readJson(acceptRes);
        long travelFee = acceptedJson.path("pricing").path("travelFee").asLong();
        long quotedTotal = acceptedJson.path("pricing").path("quotedTotal").asLong();
        long depositAmount = acceptedJson.path("pricing").path("depositAmount").asLong();
        assertThat(travelFee).isGreaterThan(0);
        assertThat(quotedTotal).isEqualTo(500000 + travelFee + 100000);
        assertThat(depositAmount).isEqualTo(Math.round(quotedTotal * 0.5));

        // Partner 1's offer is now SUPERSEDED
        MatchingOffer p1Offer = store.offers.stream()
                .filter(o -> o.getOrder().getId().equals(orderId) && o.getPartner().getUserId().equals(partnerUser1.getId()))
                .findFirst().orElseThrow();
        assertThat(p1Offer.getStatus()).isEqualTo(MatchingOfferStatus.SUPERSEDED);

        // 3. Farmer confirms contract and initializes deposit
        MvcResult checkoutRes = mvc.perform(post("/api/v1/orders/{orderId}/confirm-deposit", orderId)
                        .header("Authorization", bearer(farmer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(depositAmount))
                .andExpect(jsonPath("$.provider").value("mock"))
                .andReturn();

        UUID paymentId = UUID.fromString(readJson(checkoutRes).path("paymentId").asText());

        // 4. Mock payment completes (owner allowed) -> webhook marks SCHEDULED and unlocks phones
        mvc.perform(post("/api/v1/payments/mock/{paymentId}/complete", paymentId)
                        .header("Authorization", bearer(farmer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processed").value(true))
                .andExpect(jsonPath("$.outcome").value("SCHEDULED"))
                .andExpect(jsonPath("$.orderStatus").value("SCHEDULED"));

        mvc.perform(get("/api/v1/orders/{orderId}", orderId)
                        .header("Authorization", bearer(farmer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SCHEDULED"))
                .andExpect(jsonPath("$.phonesUnlocked").value(true))
                .andExpect(jsonPath("$.farmerPhone").value("+84901111111"))
                .andExpect(jsonPath("$.partnerPhone").value("+84904444444"));
    }

    @Test
    void e1_rejectsLeadTimeTooShortDraftGardenAndNoFlyZoneOnFlightDate() throws Exception {
        LocalDate tooSoon = LocalDate.ofInstant(clock.instant(), GardenService.VN_ZONE).plusDays(6);
        mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s"}
                                """.formatted(approvedField.getId(), tooSoon)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LEAD_TIME_TOO_SHORT"));

        mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s"}
                                """.formatted(draftField.getId(), validFlightDate)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("GARDEN_NOT_APPROVED"));

        store.noFlyZones.add(new NoFlyZone(
                "Vùng cấm diễn tập", "Tạm thời", NFZ_POLYGON,
                validFlightDate, validFlightDate, admin, clock.instant()));

        mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s"}
                                """.formatted(approvedField.getId(), validFlightDate)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NO_FLY_ON_DATE"));
    }

    @Test
    void e2_noEligiblePartnersCancelsImmediately_andJ1ExpiresAfter12Hours() throws Exception {
        // Move both partners far out of radius (500 km)
        store.partners.clear();
        PartnerProfile farPartner = createApprovedPartner(partnerUser1, "Far", "+84903333333", 21.0, 105.8, clock.instant());
        store.partners.put(farPartner.getUserId(), farPartner);

        mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s"}
                                """.formatted(approvedField.getId(), validFlightDate)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.cancelReason").value("NO_PARTNER"))
                .andExpect(jsonPath("$.offeredPartnerCount").value(0));

        // Restore eligible partner for J1 timeout test
        store.partners.clear();
        store.partners.put(partner1.getUserId(), partner1);
        MvcResult res = mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s"}
                                """.formatted(approvedField.getId(), validFlightDate)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_PARTNER"))
                .andReturn();

        UUID orderId = UUID.fromString(readJson(res).path("id").asText());
        clock.advance(Duration.ofHours(12).plusSeconds(5));
        int expired = scheduler.expireTimedOutOffers();

        assertThat(expired).isEqualTo(1);
        assertThat(store.orders.get(orderId).getStatus()).isEqualTo(OrderStatus.CANCELLED);
        assertThat(store.offers.stream().filter(o -> o.getOrder().getId().equals(orderId)).allMatch(o -> o.getStatus() == MatchingOfferStatus.TIMEOUT)).isTrue();
    }

    @Test
    void e3_twoPartnersAcceptSimultaneously_onlyOneWins() throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fieldId":"%s","flightDate":"%s"}
                                """.formatted(approvedField.getId(), validFlightDate)))
                .andExpect(status().isCreated())
                .andReturn();
        UUID orderId = UUID.fromString(readJson(res).path("id").asText());

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        try {
            Future<Integer> f1 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return mvc.perform(post("/api/v1/partner/offers/{orderId}/accept", orderId)
                                .header("Authorization", bearer(partnerUser1))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"droneId\":\"" + drone1.getId() + "\"}"))
                        .andReturn().getResponse().getStatus();
            });
            Future<Integer> f2 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return mvc.perform(post("/api/v1/partner/offers/{orderId}/accept", orderId)
                                .header("Authorization", bearer(partnerUser2))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"droneId\":\"" + drone2.getId() + "\"}"))
                        .andReturn().getResponse().getStatus();
            });
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();

            List<Integer> statuses = List.of(f1.get(10, TimeUnit.SECONDS), f2.get(10, TimeUnit.SECONDS));
            assertThat(statuses).containsExactlyInAnyOrder(200, 409);

            long acceptedCount = store.offers.stream()
                    .filter(o -> o.getOrder().getId().equals(orderId) && o.getStatus() == MatchingOfferStatus.ACCEPTED)
                    .count();
            long supersededCount = store.offers.stream()
                    .filter(o -> o.getOrder().getId().equals(orderId) && o.getStatus() == MatchingOfferStatus.SUPERSEDED)
                    .count();
            assertThat(acceptedCount).isEqualTo(1);
            assertThat(supersededCount).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void e4_webhookSecurityIdempotency_j2HoldExpiry_andLateRefund() throws Exception {
        var checkout = createOrderAcceptAndInitDeposit(partnerUser1, drone1);
        UUID orderId = checkout.orderId();
        UUID paymentId = checkout.paymentId();
        long amount = checkout.depositAmount();

        String badSigBody = "{\"paymentId\":\"%s\",\"gatewayRef\":\"REF-BAD\",\"amount\":%d,\"status\":\"PAID\"}"
                .formatted(paymentId, amount);
        mvc.perform(post("/api/v1/webhooks/payments/mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Webhook-Signature", "invalid-signature")
                        .content(badSigBody))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_WEBHOOK_SIGNATURE"));

        String wrongAmtBody = "{\"paymentId\":\"%s\",\"gatewayRef\":\"REF-AMT\",\"amount\":%d,\"status\":\"PAID\"}"
                .formatted(paymentId, amount + 1000);
        mvc.perform(post("/api/v1/webhooks/payments/mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Webhook-Signature", gateway.sign(wrongAmtBody))
                        .content(wrongAmtBody))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("AMOUNT_MISMATCH"));

        // Advance past 30m hold -> J2 expires order
        clock.advance(Duration.ofMinutes(31));
        assertThat(scheduler.expireUnpaidHolds()).isEqualTo(1);
        assertThat(store.orders.get(orderId).getStatus()).isEqualTo(OrderStatus.CANCELLED);

        // Late valid webhook arrives -> auto-refunded
        String lateBody = "{\"paymentId\":\"%s\",\"gatewayRef\":\"REF-LATE\",\"amount\":%d,\"status\":\"PAID\"}"
                .formatted(paymentId, amount);
        mvc.perform(post("/api/v1/webhooks/payments/mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Webhook-Signature", gateway.sign(lateBody))
                        .content(lateBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("LATE_PAYMENT_REFUNDED"));

        assertThat(store.payments.values().stream()
                .anyMatch(p -> p.getOrder().getId().equals(orderId)
                        && p.getType() == PaymentType.REFUND
                        && p.getStatus() == PaymentStatus.REFUNDED)).isTrue();

        // Duplicate webhook replay -> ignored idempotently
        mvc.perform(post("/api/v1/webhooks/payments/mock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Webhook-Signature", gateway.sign(lateBody))
                        .content(lateBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.duplicate").value(true))
                .andExpect(jsonPath("$.outcome").value("DUPLICATE_IGNORED"));
    }

    @Test
    void e5_customerCancelWithin24hRefunds_after24hForfeitsToPartnerMinusCommission() throws Exception {
        // Free cancel within 24h
        var c1 = createOrderAcceptAndSchedule(partnerUser1, drone1);
        mvc.perform(post("/api/v1/orders/{orderId}/cancel", c1.orderId())
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Đổi kế hoạch\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        assertThat(store.payments.values().stream()
                .anyMatch(p -> p.getOrder().getId().equals(c1.orderId()) && p.getType() == PaymentType.REFUND)).isTrue();
        assertThat(store.earnings).isEmpty();

        // Late cancel after 24h -> forfeit deposit, partner receives deposit minus 10% commission
        var c2 = createOrderAcceptAndSchedule(partnerUser2, drone2);
        clock.advance(Duration.ofHours(25));
        mvc.perform(post("/api/v1/orders/{orderId}/cancel", c2.orderId())
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Hủy muộn\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        assertThat(store.earnings).hasSize(1);
        PartnerEarning earning = store.earnings.get(0);
        BigDecimal expectedCommission = BigDecimal.valueOf(Math.round(c2.depositAmount() * 0.10));
        assertThat(earning.getGrossAmount()).isEqualByComparingTo(BigDecimal.valueOf(c2.depositAmount()));
        assertThat(earning.getCommissionAmount()).isEqualByComparingTo(expectedCommission);
        assertThat(earning.getNetAmount()).isEqualByComparingTo(BigDecimal.valueOf(c2.depositAmount()).subtract(expectedCommission));
    }

    @Test
    void e6_partnerCancelRebroadcastsExcludesCancellingPartnerAndFreesOfferIndex() throws Exception {
        var scheduled = createOrderAcceptAndSchedule(partnerUser1, drone1);
        UUID orderId = scheduled.orderId();

        // Partner 1 cancels while >= 7 days remain
        mvc.perform(post("/api/v1/orders/{orderId}/cancel", orderId)
                        .header("Authorization", bearer(partnerUser1))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Hỏng máy bay\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_PARTNER"))
                .andExpect(jsonPath("$.matchingRoundNo").value(2))
                .andExpect(jsonPath("$.offeredPartnerCount").value(1));

        assertThat(partner1.getViolationCount()).isEqualTo(1);
        assertThat(store.payments.values().stream()
                .anyMatch(p -> p.getOrder().getId().equals(orderId)
                        && p.getType() == PaymentType.REFUND
                        && p.getStatus() == PaymentStatus.REFUNDED)).isTrue();

        // Cancelling partner's offer transitioned ACCEPTED -> CANCELLED (freeing uk_matching_offers_one_accepted)
        MatchingOffer p1OldOffer = store.offers.stream()
                .filter(o -> o.getOrder().getId().equals(orderId) && o.getPartner().getUserId().equals(partnerUser1.getId()))
                .findFirst().orElseThrow();
        assertThat(p1OldOffer.getStatus()).isEqualTo(MatchingOfferStatus.CANCELLED);

        // Partner 1 cannot re-accept
        mvc.perform(post("/api/v1/partner/offers/{orderId}/accept", orderId)
                        .header("Authorization", bearer(partnerUser1))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"droneId\":\"" + drone1.getId() + "\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PARTNER_PREVIOUSLY_CANCELLED"));

        // Partner 2 received round-2 offer and accepts cleanly
        mvc.perform(post("/api/v1/partner/offers/{orderId}/accept", orderId)
                        .header("Authorization", bearer(partnerUser2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"droneId\":\"" + drone2.getId() + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AWAITING_DEPOSIT"))
                .andExpect(jsonPath("$.partnerId").value(partnerUser2.getId().toString()));
    }

    @Test
    void security_blocksUnauthenticatedWrongRoleOutsiderAndNonOwnerMockPayment() throws Exception {
        mvc.perform(post("/api/v1/orders")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fieldId\":\"" + approvedField.getId() + "\",\"flightDate\":\"" + validFlightDate + "\"}"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/partner/offers").header("Authorization", bearer(farmer)))
                .andExpect(status().isForbidden());

        var checkout = createOrderAcceptAndInitDeposit(partnerUser1, drone1);

        mvc.perform(get("/api/v1/orders/{orderId}", checkout.orderId()).header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/payments/mock/{paymentId}/complete", checkout.paymentId())
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/payments/mock/{paymentId}/complete", checkout.paymentId())
                        .header("Authorization", bearer(partnerUser1)))
                .andExpect(status().isForbidden());

        // ADMIN is allowed to complete mock deposit
        mvc.perform(post("/api/v1/payments/mock/{paymentId}/complete", checkout.paymentId())
                        .header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("SCHEDULED"));
    }

    private record CheckoutRef(UUID orderId, UUID paymentId, long depositAmount) { }

    private CheckoutRef createOrderAcceptAndInitDeposit(User partnerUser, Drone drone) throws Exception {
        MvcResult createRes = mvc.perform(post("/api/v1/orders")
                        .header("Authorization", bearer(farmer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fieldId\":\"" + approvedField.getId() + "\",\"flightDate\":\"" + validFlightDate + "\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        UUID orderId = UUID.fromString(readJson(createRes).path("id").asText());

        mvc.perform(post("/api/v1/partner/offers/{orderId}/accept", orderId)
                        .header("Authorization", bearer(partnerUser))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"droneId\":\"" + drone.getId() + "\"}"))
                .andExpect(status().isOk());

        MvcResult checkoutRes = mvc.perform(post("/api/v1/orders/{orderId}/confirm-deposit", orderId)
                        .header("Authorization", bearer(farmer)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode json = readJson(checkoutRes);
        return new CheckoutRef(orderId, UUID.fromString(json.path("paymentId").asText()), json.path("amount").asLong());
    }

    private CheckoutRef createOrderAcceptAndSchedule(User partnerUser, Drone drone) throws Exception {
        var ref = createOrderAcceptAndInitDeposit(partnerUser, drone);
        mvc.perform(post("/api/v1/payments/mock/{paymentId}/complete", ref.paymentId())
                        .header("Authorization", bearer(farmer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.orderStatus").value("SCHEDULED"));
        return ref;
    }

    private JsonNode readJson(MvcResult result) throws Exception {
        return mapper.readTree(result.getResponse().getContentAsString());
    }

    private static String bearer(User user) {
        return "Bearer token-" + user.getId();
    }

    private Field createField(Farm farm, String code, String name, CropGroup group,
                              BigDecimal areaHa, boolean difficultTerrain, boolean approved, Instant now) {
        var metrics = GeoPolygonMath.parseAndMeasure(mapper, FIELD_POLYGON);
        Field field = new Field(farm, code, name, metrics.normalizedGeoJson(), now);
        field.updateGardenDetails(name, group, "OM5451", areaHa, areaHa, metrics.perimeterM(),
                BigDecimal.ZERO, false, difficultTerrain, "Cần Thơ", "Ô Môn", null,
                metrics.normalizedGeoJson(), metrics.centroidLat(), metrics.centroidLng(), now);
        if (approved) {
            field.approve(admin, difficultTerrain, now);
        }
        return field;
    }

    private PartnerProfile createApprovedPartner(User user, String name, String phone,
                                                 double lat, double lng, Instant now) {
        PartnerProfile profile = new PartnerProfile(user, PartnerType.INDIVIDUAL, name, phone, now);
        profile.submitFlightProfile(name, phone, LocalDate.of(1990, 1, 1),
                lat, lng, new BigDecimal("30.00"), null, "Cần Thơ", "Ninh Kiều", now);
        profile.approve(admin, "OK", now);
        return profile;
    }

    private PartnerDocument createApprovedLicense(PartnerProfile profile, String docNo, LocalDate expiry, Instant now) {
        PartnerDocument doc = new PartnerDocument(profile, profile.getUser(), PartnerDocumentType.UAV_PILOT_LICENSE,
                docNo, LicenseClass.EQUIPMENT_CONTROL, "Cục Hàng không", LocalDate.of(2025, 1, 1), expiry,
                "kyc/" + profile.getUserId() + "/" + docNo + ".jpg", now);
        doc.approve(admin, "OK", now);
        return doc;
    }

    private Drone createApprovedDrone(PartnerProfile profile, String brand, String model, String serial,
                                      LocalDate regExpiry, Instant now) {
        Drone drone = new Drone(profile, brand, model, serial, now);
        drone.submitSpecs(brand, model, serial, "REG-" + serial, regExpiry,
                "kyc/" + profile.getUserId() + "/" + serial + ".jpg", model,
                new BigDecimal("50"), new BigDecimal("40"), new BigDecimal("10"),
                new BigDecimal("10"), null, "[\"SPRAY\"]", now);
        drone.approve(admin, "OK", now);
        return drone;
    }

    static final class TestContextHolder {
        static InMemoryStore store;
        static TestClock clock;
        static ObjectMapper mapper;
        static MockPaymentGateway gateway;
    }

    static final class InMemoryStore {
        final Map<UUID, User> users = new LinkedHashMap<>();
        final Map<UUID, Field> fields = new LinkedHashMap<>();
        final List<NoFlyZone> noFlyZones = new ArrayList<>();
        final Map<UUID, PartnerProfile> partners = new LinkedHashMap<>();
        final List<PartnerDocument> documents = new ArrayList<>();
        final Map<UUID, Drone> drones = new LinkedHashMap<>();
        final Map<UUID, ServiceOrder> orders = new LinkedHashMap<>();
        final List<MatchingOffer> offers = new ArrayList<>();
        final Map<UUID, Contract> contracts = new LinkedHashMap<>();
        final Map<UUID, Payment> payments = new LinkedHashMap<>();
        final List<PartnerEarning> earnings = new ArrayList<>();
        final List<AuditLog> audits = new ArrayList<>();
        final List<Notification> notifications = new ArrayList<>();
    }

    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    static class TestFlow3Config {
        @Bean Clock clock() { return TestContextHolder.clock; }
        @Bean ObjectMapper objectMapper() { return TestContextHolder.mapper; }
        @Bean AuthProperties authProperties() { return new AuthProperties(0); }
        @Bean CorsProperties corsProperties() { return new CorsProperties(List.of("*")); }
        @Bean ExpoPushProperties expoPushProperties() { return new ExpoPushProperties(false, "https://exp.host"); }
        @Bean PaymentProperties paymentProperties() { return new PaymentProperties("mock", TEST_WEBHOOK_SECRET, "https://sandbox.agridrone.vn/pay"); }
        @Bean SecurityErrorHandler securityErrorHandler(ObjectMapper json) { return new SecurityErrorHandler(json); }
        @Bean ApiExceptionHandler apiExceptionHandler() { return new ApiExceptionHandler(); }
        @Bean MockPaymentGateway paymentGateway() { return TestContextHolder.gateway; }

        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                if (token == null || !token.startsWith("token-")) {
                    throw new BadJwtException("Invalid test token");
                }
                String id = token.substring("token-".length());
                return Jwt.withTokenValue(token)
                        .header("alg", "none")
                        .subject(id)
                        .issuedAt(TestContextHolder.clock.instant())
                        .expiresAt(TestContextHolder.clock.instant().plusSeconds(3600))
                        .build();
            };
        }

        @Bean
        DeviceJwtConverter deviceJwtConverter() {
            JwtUserProvisioningService provisioning = mock(JwtUserProvisioningService.class);
            when(provisioning.resolveOrProvision(any(), any())).thenAnswer(inv -> {
                UUID id = inv.getArgument(0);
                User user = TestContextHolder.store.users.get(id);
                if (user == null) {
                    throw new IllegalArgumentException("Unknown test user: " + id);
                }
                return user;
            });
            return new DeviceJwtConverter(provisioning);
        }

        @Bean
        org.springframework.web.cors.CorsConfigurationSource corsConfigurationSource(CorsProperties props) {
            return TestSecurityFilterChainFactory.cors(props);
        }

        @Bean
        org.springframework.security.web.SecurityFilterChain securityFilterChain(
                org.springframework.security.config.annotation.web.builders.HttpSecurity http,
                DeviceJwtConverter converter,
                SecurityErrorHandler errors) throws Exception {
            return TestSecurityFilterChainFactory.create(http, converter, errors);
        }

        @Bean
        PlatformConfigService platformConfigService() {
            SystemSettingRepository repo = mock(SystemSettingRepository.class);
            when(repo.findById(anyString())).thenReturn(Optional.empty());
            return new PlatformConfigService(repo);
        }

        @Bean
        OrderPricingService orderPricingService(PlatformConfigService cfg) {
            return new OrderPricingService(cfg);
        }

        @Bean
        NotificationDispatchService notificationDispatchService(ExpoPushProperties pushProps, ObjectMapper json) {
            NotificationRepository repo = mock(NotificationRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                Notification n = inv.getArgument(0);
                TestContextHolder.store.notifications.add(n);
                return n;
            });
            return new NotificationDispatchService(repo, pushProps, json);
        }

        @Bean
        ServiceOrderRepository serviceOrderRepository() {
            ServiceOrderRepository repo = mock(ServiceOrderRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.save(any())).thenAnswer(inv -> {
                ServiceOrder o = inv.getArgument(0);
                synchronized (store.orders) {
                    store.orders.put(o.getId(), o);
                }
                return o;
            });
            when(repo.findDetailById(any())).thenAnswer(inv -> {
                synchronized (store.orders) {
                    return Optional.ofNullable(store.orders.get(inv.getArgument(0)));
                }
            });
            when(repo.lockById(any())).thenAnswer(inv -> {
                synchronized (store.orders) {
                    return Optional.ofNullable(store.orders.get(inv.getArgument(0)));
                }
            });
            when(repo.claimPendingOrder(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), any(), any(), any()))
                    .thenAnswer(inv -> {
                        synchronized (store.orders) {
                            UUID orderId = inv.getArgument(0);
                            ServiceOrder order = store.orders.get(orderId);
                            if (order == null || order.getStatus() != OrderStatus.PENDING_PARTNER) {
                                return 0;
                            }
                            PartnerProfile p = store.partners.get(inv.getArgument(1));
                            Drone d = store.drones.get(inv.getArgument(2));
                            order.assignAcceptedPartner(
                                    p, d,
                                    inv.getArgument(3), inv.getArgument(4), inv.getArgument(5),
                                    inv.getArgument(6), inv.getArgument(7), inv.getArgument(8),
                                    inv.getArgument(9), inv.getArgument(11), inv.getArgument(12),
                                    inv.getArgument(13));
                            return 1;
                        }
                    });
            when(repo.sumBookedAreaHaForPartnerOnDate(any(), any())).thenAnswer(inv -> {
                UUID partnerId = inv.getArgument(0);
                LocalDate date = inv.getArgument(1);
                synchronized (store.orders) {
                    return store.orders.values().stream()
                            .filter(o -> o.getPartner() != null && o.getPartner().getUserId().equals(partnerId))
                            .filter(o -> date.equals(o.getFlightDate()))
                            .filter(o -> o.getStatus() == OrderStatus.AWAITING_DEPOSIT
                                    || o.getStatus() == OrderStatus.SCHEDULED
                                    || o.getStatus() == OrderStatus.IN_PROGRESS)
                            .map(ServiceOrder::getTotalAreaHa)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                }
            });
            when(repo.findByFarmerIdOrderByCreatedAtDesc(any())).thenAnswer(inv -> {
                UUID farmerId = inv.getArgument(0);
                return store.orders.values().stream()
                        .filter(o -> o.getFarmer().getId().equals(farmerId))
                        .sorted(Comparator.comparing(ServiceOrder::getCreatedAt).reversed())
                        .toList();
            });
            when(repo.findByPartnerUserIdOrderByCreatedAtDesc(any())).thenAnswer(inv -> {
                UUID partnerId = inv.getArgument(0);
                return store.orders.values().stream()
                        .filter(o -> o.getPartner() != null && o.getPartner().getUserId().equals(partnerId))
                        .sorted(Comparator.comparing(ServiceOrder::getCreatedAt).reversed())
                        .toList();
            });
            when(repo.findExpiredPendingPartnerOrders(any())).thenAnswer(inv -> {
                Instant now = inv.getArgument(0);
                return store.orders.values().stream()
                        .filter(o -> o.getStatus() == OrderStatus.PENDING_PARTNER
                                && o.getOfferExpiresAt() != null && !o.getOfferExpiresAt().isAfter(now))
                        .toList();
            });
            when(repo.findExpiredAwaitingDepositOrders(any())).thenAnswer(inv -> {
                Instant now = inv.getArgument(0);
                return store.orders.values().stream()
                        .filter(o -> o.getStatus() == OrderStatus.AWAITING_DEPOSIT
                                && o.getHoldExpiresAt() != null && !o.getHoldExpiresAt().isAfter(now))
                        .toList();
            });
            return repo;
        }

        @Bean
        MatchingOfferRepository matchingOfferRepository() {
            MatchingOfferRepository repo = mock(MatchingOfferRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.save(any())).thenAnswer(inv -> {
                MatchingOffer o = inv.getArgument(0);
                synchronized (store.offers) {
                    if (!store.offers.contains(o)) {
                        store.offers.add(o);
                    }
                }
                return o;
            });
            when(repo.findByOrderIdOrderByDistanceKmAsc(any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                synchronized (store.offers) {
                    return store.offers.stream()
                            .filter(o -> o.getOrder().getId().equals(orderId))
                            .sorted(Comparator.comparing(MatchingOffer::getDistanceKm, Comparator.nullsLast(Comparator.naturalOrder())))
                            .toList();
                }
            });
            when(repo.findByOrderIdAndStatus(any(), any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                MatchingOfferStatus status = inv.getArgument(1);
                synchronized (store.offers) {
                    return store.offers.stream()
                            .filter(o -> o.getOrder().getId().equals(orderId) && o.getStatus() == status)
                            .toList();
                }
            });
            when(repo.findFirstByOrderIdAndPartnerUserIdOrderByRoundNoDescOfferedAtDesc(any(), any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                UUID partnerId = inv.getArgument(1);
                synchronized (store.offers) {
                    return store.offers.stream()
                            .filter(o -> o.getOrder().getId().equals(orderId) && o.getPartner().getUserId().equals(partnerId))
                            .max(Comparator.comparingInt((MatchingOffer o) -> o.getRoundNo() == null ? 0 : o.getRoundNo())
                                    .thenComparing(MatchingOffer::getOfferedAt));
                }
            });
            when(repo.findOpenOffersForPartner(any(), any())).thenAnswer(inv -> {
                UUID partnerId = inv.getArgument(0);
                Instant now = inv.getArgument(1);
                synchronized (store.offers) {
                    return store.offers.stream()
                            .filter(o -> o.getPartner().getUserId().equals(partnerId))
                            .filter(o -> o.getStatus() == MatchingOfferStatus.OFFERED)
                            .filter(o -> o.getExpiresAt().isAfter(now))
                            .filter(o -> o.getOrder().getStatus() == OrderStatus.PENDING_PARTNER)
                            .toList();
                }
            });
            when(repo.findCancelledPartnerIdsByOrderId(any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                synchronized (store.offers) {
                    return store.offers.stream()
                            .filter(o -> o.getOrder().getId().equals(orderId) && o.getStatus() == MatchingOfferStatus.CANCELLED)
                            .map(o -> o.getPartner().getUserId())
                            .collect(Collectors.toSet());
                }
            });
            return repo;
        }

        @Bean
        PartnerProfileRepository partnerProfileRepository() {
            PartnerProfileRepository repo = mock(PartnerProfileRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.partners.get(inv.getArgument(0))));
            when(repo.lockById(any())).thenAnswer(inv -> Optional.ofNullable(store.partners.get(inv.getArgument(0))));
            when(repo.findApprovedActivePartners()).thenAnswer(inv -> new ArrayList<>(store.partners.values()));
            when(repo.save(any())).thenAnswer(inv -> {
                PartnerProfile p = inv.getArgument(0);
                store.partners.put(p.getUserId(), p);
                return p;
            });
            return repo;
        }

        @Bean
        PartnerDocumentRepository partnerDocumentRepository() {
            PartnerDocumentRepository repo = mock(PartnerDocumentRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(any(), any()))
                    .thenAnswer(inv -> {
                        UUID pid = inv.getArgument(0);
                        PartnerDocumentType type = inv.getArgument(1);
                        return store.documents.stream()
                                .filter(d -> d.getPartner().getUserId().equals(pid) && d.getDocumentType() == type)
                                .max(Comparator.comparing(PartnerDocument::getCreatedAt));
                    });
            return repo;
        }

        @Bean
        DroneRepository droneRepository() {
            DroneRepository repo = mock(DroneRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.findApprovedActiveDronesByPartnerUserId(any())).thenAnswer(inv -> {
                UUID pid = inv.getArgument(0);
                return store.drones.values().stream()
                        .filter(d -> d.getPartner().getUserId().equals(pid)
                                && d.getReviewStatus() == VerificationStatus.APPROVED
                                && d.getStatus() == DroneStatus.ACTIVE
                                && d.getDeletedAt() == null)
                        .toList();
            });
            when(repo.findByIdAndPartnerUserIdAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> {
                UUID droneId = inv.getArgument(0);
                UUID pid = inv.getArgument(1);
                Drone d = store.drones.get(droneId);
                return (d != null && d.getPartner().getUserId().equals(pid) && d.getDeletedAt() == null)
                        ? Optional.of(d) : Optional.empty();
            });
            return repo;
        }

        @Bean
        PartnerMatchingService partnerMatchingService(PartnerProfileRepository partners,
                                                      PartnerDocumentRepository docs,
                                                      DroneRepository drones,
                                                      ServiceOrderRepository orders,
                                                      OrderPricingService pricing,
                                                      PlatformConfigService cfg,
                                                      ObjectMapper json) {
            return new PartnerMatchingService(partners, docs, drones, orders, pricing, cfg, json);
        }

        @Bean
        UserRepository userRepository() {
            UserRepository repo = mock(UserRepository.class);
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(TestContextHolder.store.users.get(inv.getArgument(0))));
            return repo;
        }

        @Bean
        FieldRepository fieldRepository() {
            FieldRepository repo = mock(FieldRepository.class);
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(TestContextHolder.store.fields.get(inv.getArgument(0))));
            return repo;
        }

        @Bean
        NoFlyZoneRepository noFlyZoneRepository() {
            NoFlyZoneRepository repo = mock(NoFlyZoneRepository.class);
            when(repo.findByActiveTrueAndDeletedAtIsNull()).thenAnswer(inv -> TestContextHolder.store.noFlyZones);
            return repo;
        }

        @Bean
        ContractRepository contractRepository() {
            ContractRepository repo = mock(ContractRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.save(any())).thenAnswer(inv -> {
                Contract c = inv.getArgument(0);
                store.contracts.put(c.getId(), c);
                return c;
            });
            when(repo.findCurrentActiveByOrderId(any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                return store.contracts.values().stream()
                        .filter(c -> c.getOrder().getId().equals(orderId))
                        .filter(c -> c.getStatus() != ContractStatus.VOIDED && c.getStatus() != ContractStatus.EXPIRED)
                        .max(Comparator.comparing(Contract::getCreatedAt));
            });
            return repo;
        }

        @Bean
        PaymentRepository paymentRepository() {
            PaymentRepository repo = mock(PaymentRepository.class);
            InMemoryStore store = TestContextHolder.store;
            when(repo.save(any())).thenAnswer(inv -> {
                Payment p = inv.getArgument(0);
                store.payments.put(p.getId(), p);
                return p;
            });
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.payments.get(inv.getArgument(0))));
            when(repo.findByWebhookPayloadHash(any())).thenAnswer(inv -> {
                String hash = inv.getArgument(0);
                return store.payments.values().stream()
                        .filter(p -> hash != null && hash.equals(p.getWebhookPayloadHash()))
                        .findFirst();
            });
            when(repo.findFirstByOrderIdAndTypeAndStatusOrderByCreatedAtDesc(any(), any(), any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                PaymentType type = inv.getArgument(1);
                PaymentStatus status = inv.getArgument(2);
                return store.payments.values().stream()
                        .filter(p -> p.getOrder().getId().equals(orderId) && p.getType() == type && p.getStatus() == status)
                        .max(Comparator.comparing(Payment::getCreatedAt));
            });
            when(repo.findByOrderIdOrderByCreatedAtDesc(any())).thenAnswer(inv -> {
                UUID orderId = inv.getArgument(0);
                return store.payments.values().stream()
                        .filter(p -> p.getOrder().getId().equals(orderId))
                        .sorted(Comparator.comparing(Payment::getCreatedAt).reversed())
                        .toList();
            });
            return repo;
        }

        @Bean
        PartnerEarningRepository partnerEarningRepository() {
            PartnerEarningRepository repo = mock(PartnerEarningRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                PartnerEarning e = inv.getArgument(0);
                TestContextHolder.store.earnings.add(e);
                return e;
            });
            return repo;
        }

        @Bean
        AuditLogRepository auditLogRepository() {
            AuditLogRepository repo = mock(AuditLogRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                AuditLog a = inv.getArgument(0);
                TestContextHolder.store.audits.add(a);
                return a;
            });
            return repo;
        }

        @Bean
        OrderService orderService(UserRepository users, FieldRepository fields, NoFlyZoneRepository nfzs,
                                  PartnerProfileRepository partners, DroneRepository drones,
                                  ServiceOrderRepository orders, MatchingOfferRepository offers,
                                  ContractRepository contracts, PaymentRepository payments,
                                  PartnerEarningRepository earnings, AuditLogRepository audits,
                                  NotificationDispatchService notifier, PartnerMatchingService matching,
                                  OrderPricingService pricing, PlatformConfigService cfg,
                                  MockPaymentGateway gw, ObjectMapper json, Clock clk) {
            return new OrderService(users, fields, nfzs, partners, drones, orders, offers, contracts,
                    payments, earnings, audits, notifier, matching, pricing, cfg, gw, json, clk);
        }

        @Bean
        OrderLifecycleScheduler orderLifecycleScheduler(ServiceOrderRepository orders, MatchingOfferRepository offers,
                                                        ContractRepository contracts, AuditLogRepository audits,
                                                        NotificationDispatchService notifier, Clock clk) {
            return new OrderLifecycleScheduler(orders, offers, contracts, audits, notifier, clk);
        }

        @Bean OrderController orderController(OrderService os, AuthProperties ap) { return new OrderController(os, ap); }
        @Bean PartnerOrderController partnerOrderController(OrderService os) { return new PartnerOrderController(os); }
        @Bean PaymentWebhookController paymentWebhookController(OrderService os) { return new PaymentWebhookController(os); }
        @Bean MockPaymentController mockPaymentController(OrderService os) { return new MockPaymentController(os); }
    }
}
