package com.droneapp.execution;

import com.droneapp.module.execution.dto.OrderExecutionDtos;
import com.droneapp.module.execution.entity.ExecutionLog;
import com.droneapp.module.execution.repository.ExecutionLogRepository;
import com.droneapp.module.execution.service.OrderExecutionScheduler;
import com.droneapp.module.execution.service.OrderExecutionService;
import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.SystemSettingRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.NotificationDispatchService;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.order.enums.OrderStatus;
import com.droneapp.module.order.repository.ServiceOrderRepository;
import com.droneapp.module.order.service.PartnerMatchingService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.entity.PartnerViolation;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.repository.PartnerViolationRepository;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.module.payment.entity.PartnerEarning;
import com.droneapp.module.payment.entity.Payment;
import com.droneapp.module.payment.repository.PartnerEarningRepository;
import com.droneapp.module.payment.repository.PaymentRepository;
import com.droneapp.module.payment.service.PaymentGateway;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class OrderExecutionFlowTest {
    private static final Instant NOW = Instant.parse("2026-12-30T10:00:00Z");
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

    private Clock clock;
    private ServiceOrderRepository orders;
    private ExecutionLogRepository logs;
    private UserRepository users;
    private PartnerProfileRepository partners;
    private DroneRepository drones;
    private PartnerViolationRepository violations;
    private NoFlyZoneRepository noFlyZones;
    private PaymentRepository payments;
    private PartnerEarningRepository earnings;
    private PartnerMatchingService matching;
    private PlatformConfigService config;
    private PaymentGateway paymentGateway;
    private AuditLogRepository auditLogs;
    private NotificationDispatchService notifier;

    private final Map<UUID, ServiceOrder> orderStore = new HashMap<>();
    private final Map<UUID, User> userStore = new HashMap<>();
    private final Map<UUID, PartnerProfile> partnerStore = new HashMap<>();
    private final Map<UUID, Drone> droneStore = new HashMap<>();
    private final List<ExecutionLog> logStore = new ArrayList<>();
    private final List<PartnerViolation> violationStore = new ArrayList<>();
    private final List<Payment> paymentStore = new ArrayList<>();
    private final List<PartnerEarning> earningStore = new ArrayList<>();
    private final List<AuditLog> auditStore = new ArrayList<>();

    private OrderExecutionService service;
    private User farmer;
    private User partnerUser;
    private User admin;
    private PartnerProfile partnerProfile;
    private Drone drone1;
    private Drone drone2;

    @BeforeEach
    void setUp() {
        clock = Clock.fixed(NOW, ZoneOffset.UTC);
        orders = mock(ServiceOrderRepository.class);
        logs = mock(ExecutionLogRepository.class);
        users = mock(UserRepository.class);
        partners = mock(PartnerProfileRepository.class);
        drones = mock(DroneRepository.class);
        violations = mock(PartnerViolationRepository.class);
        noFlyZones = mock(NoFlyZoneRepository.class);
        payments = mock(PaymentRepository.class);
        earnings = mock(PartnerEarningRepository.class);
        matching = mock(PartnerMatchingService.class);
        SystemSettingRepository settings = mock(SystemSettingRepository.class);
        when(settings.findById(any())).thenReturn(Optional.empty());
        config = new PlatformConfigService(settings);
        paymentGateway = mock(PaymentGateway.class);
        auditLogs = mock(AuditLogRepository.class);
        notifier = mock(NotificationDispatchService.class);

        farmer = new User(UUID.randomUUID(), Role.FARMER, "Khách Hàng", "+84901111111", "farmer@test.vn", NOW);
        partnerUser = new User(UUID.randomUUID(), Role.PARTNER, "Phi Công", "+84902222222", "pilot@test.vn", NOW);
        admin = new User(UUID.randomUUID(), Role.ADMIN, "Admin", "+84909999999", "admin@test.vn", NOW);
        userStore.put(farmer.getId(), farmer);
        userStore.put(partnerUser.getId(), partnerUser);
        userStore.put(admin.getId(), admin);

        partnerProfile = new PartnerProfile(partnerUser, PartnerType.INDIVIDUAL, "Đội bay A", "+84902222222", NOW);
        partnerStore.put(partnerProfile.getUserId(), partnerProfile);

        drone1 = new Drone(partnerProfile, "DJI", "T50", "SN-1", NOW);
        drone1.submitSpecs("DJI", "T50", "SN-1", "REG-1", TODAY.plusYears(1), "kyc/a", null,
                new BigDecimal("92"), new BigDecimal("40"), new BigDecimal("9"), new BigDecimal("20"),
                "https://img/1.jpg",
                PartnerService.buildSprayingModulesJson(
                        new BigDecimal("40"), new BigDecimal("9"), new BigDecimal("20"),
                        List.of(new PartnerDtosStub().approvedCrop(DroneCropType.DURIAN))),
                NOW);
        drone1.approve(admin, "OK", NOW);

        drone2 = new Drone(partnerProfile, "DJI", "T40", "SN-2", NOW);
        drone2.submitSpecs("DJI", "T40", "SN-2", "REG-2", TODAY.plusYears(1), "kyc/b", null,
                new BigDecimal("85"), new BigDecimal("40"), new BigDecimal("8"), new BigDecimal("18"),
                "https://img/2.jpg",
                PartnerService.buildSprayingModulesJson(
                        new BigDecimal("40"), new BigDecimal("8"), new BigDecimal("18"),
                        List.of(new PartnerDtosStub().approvedCrop(DroneCropType.DURIAN))),
                NOW);
        drone2.approve(admin, "OK", NOW);

        droneStore.put(drone1.getId(), drone1);
        droneStore.put(drone2.getId(), drone2);

        when(users.findById(any())).thenAnswer(inv -> Optional.ofNullable(userStore.get(inv.<UUID>getArgument(0))));
        when(users.lockById(any())).thenAnswer(inv -> Optional.ofNullable(userStore.get(inv.<UUID>getArgument(0))));
        when(users.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(partners.lockById(any())).thenAnswer(inv -> Optional.ofNullable(partnerStore.get(inv.<UUID>getArgument(0))));
        when(partners.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(drones.findById(any())).thenAnswer(inv -> Optional.ofNullable(droneStore.get(inv.<UUID>getArgument(0))));
        when(drones.findApprovedActiveDronesByPartnerUserId(any())).thenReturn(List.of(drone1, drone2));
        when(orders.lockById(any())).thenAnswer(inv -> Optional.ofNullable(orderStore.get(inv.<UUID>getArgument(0))));
        when(orders.findDetailById(any())).thenAnswer(inv -> Optional.ofNullable(orderStore.get(inv.<UUID>getArgument(0))));
        when(orders.save(any())).thenAnswer(inv -> {
            ServiceOrder o = inv.getArgument(0);
            orderStore.put(o.getId(), o);
            return o;
        });
        when(orders.findByStatus(any())).thenAnswer(inv -> {
            OrderStatus st = inv.getArgument(0);
            return orderStore.values().stream().filter(o -> o.getStatus() == st).toList();
        });
        when(orders.sumBookedAreaHaForPartnerOnDate(any(), any())).thenReturn(BigDecimal.ZERO);
        when(logs.save(any())).thenAnswer(inv -> {
            ExecutionLog l = inv.getArgument(0);
            logStore.add(l);
            return l;
        });
        when(logs.findByOrderIdOrderByCreatedAtAsc(any())).thenAnswer(inv -> {
            UUID oid = inv.getArgument(0);
            return logStore.stream().filter(l -> l.getOrder().getId().equals(oid)).toList();
        });
        when(violations.save(any())).thenAnswer(inv -> {
            PartnerViolation v = inv.getArgument(0);
            violationStore.add(v);
            return v;
        });
        when(violations.countByPartnerUserIdAndCreatedAtAfter(any(), any())).thenAnswer(inv -> {
            UUID pid = inv.getArgument(0);
            Instant since = inv.getArgument(1);
            return violationStore.stream()
                    .filter(v -> v.getPartner().getUserId().equals(pid) && v.getCreatedAt().isAfter(since))
                    .count();
        });
        when(noFlyZones.findByActiveTrueAndDeletedAtIsNull()).thenReturn(List.of());
        when(payments.save(any())).thenAnswer(inv -> {
            Payment p = inv.getArgument(0);
            paymentStore.add(p);
            return p;
        });
        when(earnings.save(any())).thenAnswer(inv -> {
            PartnerEarning e = inv.getArgument(0);
            earningStore.add(e);
            return e;
        });
        when(auditLogs.save(any())).thenAnswer(inv -> {
            AuditLog a = inv.getArgument(0);
            auditStore.add(a);
            return a;
        });
        when(matching.hasValidLicenseOnDate(any(), any())).thenReturn(true);
        when(matching.isDroneValidForOrder(any(), any(), any(), any(), any())).thenReturn(true);
        when(paymentGateway.providerName()).thenReturn("MOCK_BANK");
        when(paymentGateway.createDepositCheckout(any(), any()))
                .thenReturn(new PaymentGateway.CheckoutResult("GW-1", "https://pay.test/checkout/1"));

        service = new OrderExecutionService(
                orders, logs, users, partners, drones, violations, noFlyZones,
                payments, earnings, matching, config, paymentGateway, auditLogs, notifier,
                new ObjectMapper(), clock
        );
    }

    @Test
    void earlySettlementFormulaMatchesAllThreeBpmnExamplesExactly() {
        // Ví dụ 1: sầu riêng 5 ha, fly 2.000.000, surcharge 0, trip 50.000, planned 1, deposit 1.025.000, phun 3 ha
        var ex1 = OrderExecutionService.calculateEarlySettlement(
                new BigDecimal("2000000"), BigDecimal.ZERO, new BigDecimal("50000"),
                1, 1, BigDecimal.ZERO, new BigDecimal("1025000"),
                new BigDecimal("3"), new BigDecimal("5"), BigDecimal.ZERO, new BigDecimal("0.10")
        );
        assertThat(ex1.earlyTotal()).isEqualByComparingTo("1250000");
        assertThat(ex1.finalDue()).isEqualByComparingTo("225000");
        assertThat(ex1.commission()).isEqualByComparingTo("125000");
        assertThat(ex1.partnerEarning()).isEqualByComparingTo("1125000");

        // Ví dụ 2: phun 2 ha -> hoàn 175.000 vào ví khách
        var ex2 = OrderExecutionService.calculateEarlySettlement(
                new BigDecimal("2000000"), BigDecimal.ZERO, new BigDecimal("50000"),
                1, 1, BigDecimal.ZERO, new BigDecimal("1025000"),
                new BigDecimal("2"), new BigDecimal("5"), BigDecimal.ZERO, new BigDecimal("0.10")
        );
        assertThat(ex2.earlyTotal()).isEqualByComparingTo("850000");
        assertThat(ex2.finalDue()).isEqualByComparingTo("-175000");
        assertThat(ex2.commission()).isEqualByComparingTo("85000");
        assertThat(ex2.partnerEarning()).isEqualByComparingTo("765000");

        // Ví dụ 3 (đơn nhiều ngày): sầu riêng 8 ha, fly 3.200.000, trip 100.000, planned 2, deposit 1.700.000, bay 1 ngày được 5 ha
        var ex3 = OrderExecutionService.calculateEarlySettlement(
                new BigDecimal("3200000"), BigDecimal.ZERO, new BigDecimal("100000"),
                2, 1, BigDecimal.ZERO, new BigDecimal("1700000"),
                new BigDecimal("5"), new BigDecimal("8"), BigDecimal.ZERO, new BigDecimal("0.10")
        );
        assertThat(ex3.earlyTotal()).isEqualByComparingTo("2100000");
        assertThat(ex3.finalDue()).isEqualByComparingTo("400000");
        assertThat(ex3.commission()).isEqualByComparingTo("210000");
        assertThat(ex3.partnerEarning()).isEqualByComparingTo("1890000");
    }

    @Test
    void partialDoneThenResumeWithDifferentDroneAndCompleteMovesToPendingAcceptance() {
        ServiceOrder order = seedScheduledOrder("ORD-001", new BigDecimal("5.0"),
                new BigDecimal("2000000"), new BigDecimal("50000"), new BigDecimal("1025000"), 1);

        var partnerActor = new Actor(partnerUser.getId(), Role.PARTNER);
        var farmerActor = new Actor(farmer.getId(), Role.FARMER);

        // Bắt đầu phun -> IN_PROGRESS
        var started = service.startSpraying(partnerActor, order.getId());
        assertThat(started.status()).isEqualTo(OrderStatus.IN_PROGRESS);

        // Báo chưa hoàn thành 0 ha -> trả về SCHEDULED (luồng dời lịch)
        var zeroHa = service.reportProgress(partnerActor, order.getId(),
                new OrderExecutionDtos.ReportProgressRequest(false, BigDecimal.ZERO, "Trời mưa to", null));
        assertThat(zeroHa.status()).isEqualTo(OrderStatus.SCHEDULED);

        // Bắt đầu phun lại và báo phun được 3 ha -> PARTIALLY_DONE + deadline 3 ngày
        service.startSpraying(partnerActor, order.getId());
        var partial = service.reportProgress(partnerActor, order.getId(),
                new OrderExecutionDtos.ReportProgressRequest(false, new BigDecimal("3.0"), "Hết pin", "https://img/log1.jpg"));
        assertThat(partial.status()).isEqualTo(OrderStatus.PARTIALLY_DONE);
        assertThat(partial.sprayedAreaHa()).isEqualByComparingTo("3.0");
        assertThat(partial.remainingAreaHa()).isEqualByComparingTo("2.0");
        assertThat(partial.resumeDeadline()).isEqualTo(TODAY.plusDays(3));

        // Phi công chọn ngày phun tiếp (trong hạn 3 ngày) -> Khách đồng ý
        LocalDate resumeDay = TODAY.plusDays(2);
        service.proposeResumeDate(partnerActor, order.getId(), new OrderExecutionDtos.ProposeResumeDateRequest(resumeDay));
        var accepted = service.respondResumeDate(farmerActor, order.getId(),
                new OrderExecutionDtos.CustomerRespondResumeRequest(true));
        assertThat(accepted.resumeDate()).isEqualTo(resumeDay);

        // Đến ngày hẹn, phi công chọn drone KHÁC (drone2) bấm Phun tiếp -> IN_PROGRESS
        var resumed = service.resumeSpraying(partnerActor, order.getId(),
                new OrderExecutionDtos.ResumeSprayingRequest(drone2.getId()));
        assertThat(resumed.status()).isEqualTo(OrderStatus.IN_PROGRESS);
        assertThat(order.getDrone().getId()).isEqualTo(drone2.getId());

        // Phun nốt 2 ha -> Hoàn thành -> PENDING_ACCEPTANCE
        var done = service.reportProgress(partnerActor, order.getId(),
                new OrderExecutionDtos.ReportProgressRequest(true, new BigDecimal("2.0"), null, "https://img/log2.jpg"));
        assertThat(done.status()).isEqualTo(OrderStatus.PENDING_ACCEPTANCE);
        assertThat(done.sprayedAreaHa()).isEqualByComparingTo("5.0");
        assertThat(done.logs()).hasSize(2);
    }

    @Test
    void earlySettlementRefundsExcessToWalletAndTracksThreeViolationsLock() {
        ServiceOrder order = seedScheduledOrder("ORD-002", new BigDecimal("5.0"),
                new BigDecimal("2000000"), new BigDecimal("50000"), new BigDecimal("1025000"), 1);

        var partnerActor = new Actor(partnerUser.getId(), Role.PARTNER);
        var adminActor = new Actor(admin.getId(), Role.ADMIN);

        service.startSpraying(partnerActor, order.getId());
        service.reportProgress(partnerActor, order.getId(),
                new OrderExecutionDtos.ReportProgressRequest(false, new BigDecimal("2.0"), "Hỏng bơm", null));

        // Đã có 2 vi phạm trước đó trong 90 ngày -> lần này là vi phạm thứ 3 -> khóa nhận đơn 30 ngày
        violationStore.add(new PartnerViolation(partnerProfile, order, admin, "Vi phạm 1", NOW.minusSeconds(3600)));
        violationStore.add(new PartnerViolation(partnerProfile, order, admin, "Vi phạm 2", NOW.minusSeconds(1800)));

        var settled = service.settleEarlyByAdmin(adminActor, order.getId(),
                new OrderExecutionDtos.AdminEarlySettlementRequest(
                        new BigDecimal("2.0"), true, "Không hoàn thành đúng cam kết", BigDecimal.ZERO),
                "127.0.0.1");

        assertThat(settled.status()).isEqualTo(OrderStatus.COMPLETED);
        assertThat(settled.earlySettlementTotal()).isEqualByComparingTo("850000");
        assertThat(settled.refundedToWallet()).isEqualByComparingTo("175000");
        assertThat(farmer.getWalletBalance()).isEqualByComparingTo("175000");
        assertThat(partnerProfile.isBookingSuspended(NOW)).isTrue();
    }

    @Test
    void jobJ7RemindsPilotThenEscalatesAfter24HoursWithoutChangingStatus() {
        ServiceOrder order = seedScheduledOrder("ORD-003", new BigDecimal("5.0"),
                new BigDecimal("2000000"), new BigDecimal("50000"), new BigDecimal("1025000"), 1);
        service.startSpraying(new Actor(partnerUser.getId(), Role.PARTNER), order.getId());

        // Ngày hôm sau (31/12): J7 nhắc phi công, KHÔNG đổi trạng thái đơn
        Clock dayAfter = Clock.fixed(Instant.parse("2026-12-31T01:00:00Z"), ZoneOffset.UTC);
        var scheduler1 = new OrderExecutionScheduler(orders, users, config, auditLogs, notifier, dayAfter);
        var res1 = scheduler1.runExecutionSweep();
        assertThat(res1.remindedPilots()).isEqualTo(1);
        assertThat(res1.escalatedToAdmin()).isEqualTo(0);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.IN_PROGRESS);

        // Sau 25 giờ chưa trả lời: báo Admin liên hệ, đơn vẫn IN_PROGRESS
        Clock after25h = Clock.fixed(Instant.parse("2027-01-01T02:00:00Z"), ZoneOffset.UTC);
        var scheduler2 = new OrderExecutionScheduler(orders, users, config, auditLogs, notifier, after25h);
        var res2 = scheduler2.runExecutionSweep();
        assertThat(res2.escalatedToAdmin()).isEqualTo(1);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.IN_PROGRESS);
    }

    private ServiceOrder seedScheduledOrder(String code, BigDecimal areaHa, BigDecimal flyFee,
                                            BigDecimal tripFee, BigDecimal deposit, int plannedDays) {
        Farm farm = mock(Farm.class);
        Field field = mock(Field.class);
        when(field.getFarm()).thenReturn(farm);
        when(field.getMeasuredAreaHa()).thenReturn(areaHa);
        when(field.getCentroidLat()).thenReturn(10.0);
        when(field.getCentroidLng()).thenReturn(105.7);
        when(field.getProvince()).thenReturn("Cần Thơ");
        when(field.getCropGroup()).thenReturn(CropGroup.FRUIT_TREE);
        when(field.getCropType()).thenReturn("Sầu riêng");

        ServiceOrder o = ServiceOrder.createFlow3Contract(
                code, farmer, field, TODAY, "Thuốc trừ sâu", NOW.plusSeconds(3600), NOW);
        o.assignAcceptedPartner(partnerProfile, drone1, new BigDecimal("20"), flyFee, tripFee, BigDecimal.ZERO,
                flyFee.add(tripFee), deposit, new BigDecimal("5"), NOW, NOW.plusSeconds(1800), NOW);
        o.configurePlanForTest(plannedDays, tripFee, BigDecimal.ZERO);
        o.markScheduled(NOW, NOW);
        orderStore.put(o.getId(), o);
        return o;
    }

    private static final class PartnerDtosStub {
        com.droneapp.module.partner.dto.PartnerDtos.CropCapabilityResponse approvedCrop(DroneCropType ct) {
            return new com.droneapp.module.partner.dto.PartnerDtos.CropCapabilityResponse(
                    ct, new BigDecimal("9"), new BigDecimal("2"), "APPROVED", null);
        }
    }
}
