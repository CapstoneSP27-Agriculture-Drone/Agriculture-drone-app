package com.droneapp.partner;

import com.droneapp.module.admin.dto.AdminPartnerDtos;
import com.droneapp.module.admin.service.AdminPartnerService;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.order.service.PartnerMatchingService;
import com.droneapp.module.partner.dto.PartnerDtos;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.DroneCropType;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.LicenseClass;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.service.PartnerDocumentExpiryScheduler;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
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
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class PartnerRegistrationFlowTest {
    private static final Instant FIXED_NOW = Instant.parse("2026-12-22T03:00:00Z");
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 22);

    private Clock clock;
    private Instant now;
    private UserRepository users;
    private PartnerProfileRepository partners;
    private PartnerDocumentRepository documents;
    private DroneRepository drones;
    private AuditLogRepository auditLogs;
    private NotificationRepository notifications;
    private InMemoryStorage storage;

    private final Map<UUID, User> userStore = new HashMap<>();
    private final Map<UUID, PartnerProfile> profileStore = new LinkedHashMap<>();
    private final Map<UUID, PartnerDocument> docStore = new LinkedHashMap<>();
    private final Map<UUID, Drone> droneStore = new LinkedHashMap<>();
    private final List<AuditLog> recordedAudits = new ArrayList<>();
    private final List<Notification> recordedNotifications = new ArrayList<>();

    private PartnerService partnerService;
    private AdminPartnerService adminPartnerService;
    private PartnerDocumentExpiryScheduler expiryScheduler;

    private User applicant;
    private User admin;

    @BeforeEach
    void setUp() {
        now = FIXED_NOW;
        clock = new Clock() {
            @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(java.time.ZoneId zone) { return this; }
            @Override public Instant instant() { return now; }
        };
        users = mock(UserRepository.class);
        partners = mock(PartnerProfileRepository.class);
        documents = mock(PartnerDocumentRepository.class);
        drones = mock(DroneRepository.class);
        auditLogs = mock(AuditLogRepository.class);
        notifications = mock(NotificationRepository.class);
        storage = new InMemoryStorage();

        applicant = new User(UUID.randomUUID(), Role.PARTNER, "Nguyễn Văn A", "0901234567", "a@agridrone.vn", FIXED_NOW);
        admin = new User(UUID.randomUUID(), Role.ADMIN, "Admin", "0909999999", "admin@agridrone.vn", FIXED_NOW);
        applicant.approveKyc(admin, "KYC đã duyệt", FIXED_NOW);
        userStore.put(applicant.getId(), applicant);
        userStore.put(admin.getId(), admin);

        when(users.findById(any())).thenAnswer(inv -> Optional.ofNullable(userStore.get(inv.<UUID>getArgument(0))));
        when(users.lockById(any())).thenAnswer(inv -> Optional.ofNullable(userStore.get(inv.<UUID>getArgument(0))));
        when(users.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusNot(any(), any(), any()))
                .thenAnswer(inv -> {
                    String idNo = inv.getArgument(0);
                    UUID excludeId = inv.getArgument(1);
                    KycStatus excluded = inv.getArgument(2);
                    return userStore.values().stream()
                            .anyMatch(u -> !u.getId().equals(excludeId)
                                    && u.getDeletedAt() == null
                                    && u.getKycIdNumber() != null
                                    && u.getKycIdNumber().equalsIgnoreCase(idNo)
                                    && u.getKycStatus() != excluded);
                });
        when(users.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusIn(any(), any(), any()))
                .thenAnswer(inv -> {
                    String idNo = inv.getArgument(0);
                    UUID excludeId = inv.getArgument(1);
                    Collection<KycStatus> statuses = inv.getArgument(2);
                    return userStore.values().stream()
                            .anyMatch(u -> !u.getId().equals(excludeId)
                                    && u.getDeletedAt() == null
                                    && u.getKycIdNumber() != null
                                    && u.getKycIdNumber().equalsIgnoreCase(idNo)
                                    && statuses.contains(u.getKycStatus()));
                });
        when(users.existsByKycIdNumberIgnoreCaseAndRoleAndIdNotAndDeletedAtIsNullAndKycStatusIn(
                any(), any(), any(), any()))
                .thenAnswer(inv -> {
                    String idNo = inv.getArgument(0);
                    Role role = inv.getArgument(1);
                    UUID excludeId = inv.getArgument(2);
                    Collection<KycStatus> statuses = inv.getArgument(3);
                    return userStore.values().stream()
                            .anyMatch(u -> !u.getId().equals(excludeId)
                                    && u.getRole() == role
                                    && u.getDeletedAt() == null
                                    && u.getKycIdNumber() != null
                                    && u.getKycIdNumber().equalsIgnoreCase(idNo)
                                    && statuses.contains(u.getKycStatus()));
                });

        when(partners.findById(any())).thenAnswer(inv -> Optional.ofNullable(profileStore.get(inv.<UUID>getArgument(0))));
        when(partners.lockById(any())).thenAnswer(inv -> Optional.ofNullable(profileStore.get(inv.<UUID>getArgument(0))));
        when(partners.save(any())).thenAnswer(inv -> {
            PartnerProfile p = inv.getArgument(0);
            profileStore.put(p.getUserId(), p);
            return p;
        });

        when(documents.save(any())).thenAnswer(inv -> {
            PartnerDocument d = inv.getArgument(0);
            docStore.put(d.getId(), d);
            return d;
        });
        when(documents.saveAndFlush(any())).thenAnswer(inv -> documents.save(inv.getArgument(0)));
        when(documents.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtAsc(any())).thenAnswer(inv -> {
            UUID pid = inv.getArgument(0);
            return docStore.values().stream()
                    .filter(d -> d.getPartner().getUserId().equals(pid) && d.getDeletedAt() == null)
                    .toList();
        });
        when(documents.existsByDocumentTypeAndDocumentNoIgnoreCaseAndPartnerUserIdNotAndDeletedAtIsNullAndReviewStatusNot(
                any(), any(), any(), any())).thenAnswer(inv -> {
            PartnerDocumentType type = inv.getArgument(0);
            String docNo = inv.getArgument(1);
            UUID excludePartner = inv.getArgument(2);
            DocumentReviewStatus excludedStatus = inv.getArgument(3);
            return docStore.values().stream().anyMatch(d ->
                    d.getDocumentType() == type
                            && d.getDocumentNo() != null
                            && d.getDocumentNo().equalsIgnoreCase(docNo)
                            && !d.getPartner().getUserId().equals(excludePartner)
                            && d.getDeletedAt() == null
                            && d.getReviewStatus() != excludedStatus);
        });
        when(documents.findExpiredPilotLicenses(any())).thenAnswer(inv -> {
            LocalDate today = inv.getArgument(0);
            return docStore.values().stream()
                    .filter(d -> d.getDocumentType() == PartnerDocumentType.UAV_PILOT_LICENSE
                            && d.getExpiryDate() != null
                            && d.getExpiryDate().isBefore(today)
                            && d.getReviewStatus() != DocumentReviewStatus.EXPIRED
                            && d.getReviewStatus() != DocumentReviewStatus.REJECTED)
                    .toList();
        });
        when(documents.findExpiringPilotLicenses(any(), any())).thenAnswer(inv -> {
            LocalDate today = inv.getArgument(0);
            LocalDate warnUntil = inv.getArgument(1);
            return docStore.values().stream()
                    .filter(d -> d.getDocumentType() == PartnerDocumentType.UAV_PILOT_LICENSE
                            && d.getExpiryDate() != null
                            && !d.getExpiryDate().isBefore(today)
                            && !d.getExpiryDate().isAfter(warnUntil)
                            && d.getExpiryNotifiedAt() == null
                            && d.getReviewStatus() != DocumentReviewStatus.REJECTED)
                    .toList();
        });

        when(drones.save(any())).thenAnswer(inv -> {
            Drone d = inv.getArgument(0);
            droneStore.put(d.getId(), d);
            return d;
        });
        when(drones.findById(any())).thenAnswer(inv -> Optional.ofNullable(droneStore.get(inv.<UUID>getArgument(0))));
        when(drones.lockById(any())).thenAnswer(inv -> Optional.ofNullable(droneStore.get(inv.<UUID>getArgument(0))));
        when(drones.findByIdAndPartnerUserIdAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> {
            UUID id = inv.getArgument(0);
            UUID pid = inv.getArgument(1);
            return Optional.ofNullable(droneStore.get(id))
                    .filter(d -> d.getPartner().getUserId().equals(pid) && d.getDeletedAt() == null);
        });
        when(drones.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(any())).thenAnswer(inv -> {
            UUID pid = inv.getArgument(0);
            return droneStore.values().stream()
                    .filter(d -> d.getPartner().getUserId().equals(pid) && d.getDeletedAt() == null)
                    .toList();
        });
        when(drones.existsBySerialNumberIgnoreCaseAndDeletedAtIsNull(any())).thenAnswer(inv -> {
            String serial = inv.getArgument(0);
            return droneStore.values().stream()
                    .anyMatch(d -> d.getSerialNumber().equalsIgnoreCase(serial) && d.getDeletedAt() == null);
        });
        when(drones.existsBySerialNumberIgnoreCaseAndIdNotAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> {
            String serial = inv.getArgument(0);
            UUID excludeId = inv.getArgument(1);
            return droneStore.values().stream()
                    .anyMatch(d -> !d.getId().equals(excludeId)
                            && d.getSerialNumber().equalsIgnoreCase(serial)
                            && d.getDeletedAt() == null);
        });
        when(drones.existsByRegistrationNoIgnoreCaseAndDeletedAtIsNull(any())).thenAnswer(inv -> {
            String reg = inv.getArgument(0);
            return droneStore.values().stream()
                    .anyMatch(d -> reg.equalsIgnoreCase(d.getRegistrationNo()) && d.getDeletedAt() == null);
        });
        when(drones.existsByRegistrationNoIgnoreCaseAndIdNotAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> {
            String reg = inv.getArgument(0);
            UUID excludeId = inv.getArgument(1);
            return droneStore.values().stream()
                    .anyMatch(d -> !d.getId().equals(excludeId)
                            && reg.equalsIgnoreCase(d.getRegistrationNo())
                            && d.getDeletedAt() == null);
        });
        when(drones.findExpiredActiveDrones(any())).thenAnswer(inv -> {
            LocalDate today = inv.getArgument(0);
            return droneStore.values().stream()
                    .filter(d -> d.getStatus() == DroneStatus.ACTIVE
                            && d.getRegistrationExpiryDate() != null
                            && d.getRegistrationExpiryDate().isBefore(today))
                    .toList();
        });
        when(drones.findExpiringActiveDrones(any(), any())).thenAnswer(inv -> {
            LocalDate today = inv.getArgument(0);
            LocalDate warnUntil = inv.getArgument(1);
            return droneStore.values().stream()
                    .filter(d -> d.getStatus() == DroneStatus.ACTIVE
                            && d.getRegistrationExpiryDate() != null
                            && !d.getRegistrationExpiryDate().isBefore(today)
                            && !d.getRegistrationExpiryDate().isAfter(warnUntil)
                            && d.getRegistrationExpiryNotifiedAt() == null)
                    .toList();
        });

        when(auditLogs.save(any())).thenAnswer(inv -> {
            AuditLog log = inv.getArgument(0);
            recordedAudits.add(log);
            return log;
        });
        when(notifications.save(any())).thenAnswer(inv -> {
            Notification n = inv.getArgument(0);
            recordedNotifications.add(n);
            return n;
        });

        ObjectMapper objectMapper = new ObjectMapper();
        partnerService = new PartnerService(users, partners, documents, drones, storage, objectMapper, clock);
        adminPartnerService = new AdminPartnerService(
                users, partners, documents, drones, auditLogs, notifications,
                partnerService, storage, objectMapper, clock);
        expiryScheduler = new PartnerDocumentExpiryScheduler(
                documents, partners, drones, notifications, auditLogs, clock);
    }

    @Test
    void happyPathRegistersPartnerAndDroneThenAdminApprovesBothIntoEligiblePool() {
        var applicantActor = new Actor(applicant.getId(), Role.FARMER);
        String licenseKey = putPrivateKyc(applicant.getId());
        String regDocKey = putPrivateKyc(applicant.getId());

        // Bước 1 & 2: Khai hồ sơ bay -> SUBMITTED
        var submitted = partnerService.submitFlightProfile(applicantActor, validProfileRequest(
                LocalDate.of(1998, 5, 10), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(2), licenseKey));
        assertThat(submitted.registered()).isTrue();
        assertThat(submitted.stateLabel()).isEqualTo("SUBMITTED");
        assertThat(submitted.verificationStatus()).isEqualTo(VerificationStatus.PENDING);
        assertThat(submitted.serviceAreaGeojson()).isNotBlank();
        assertThat(submitted.serviceAreaGeojson()).startsWith("{\"type\":\"Polygon\",\"coordinates\":[[");
        assertThat(submitted.eligibleForOrders()).isFalse();
        assertThat(applicant.getRole()).isEqualTo(Role.PARTNER);

        // Bước 3: Thêm drone >= 2 kg với giấy phép EQUIPMENT_CONTROL -> SUBMITTED
        var partnerActor = new Actor(applicant.getId(), Role.PARTNER);
        var addedDrone = partnerService.addDrone(partnerActor, validDroneRequest(
                "SN-T50-001", "VN-UAV-001", new BigDecimal("92.5"), TODAY.plusYears(1), regDocKey));
        assertThat(addedDrone.stateLabel()).isEqualTo("SUBMITTED");
        assertThat(addedDrone.reviewStatus()).isEqualTo(VerificationStatus.PENDING);

        // Bước 6a: Admin duyệt hồ sơ đối tác -> Partner ACTIVE, nâng role lên PARTNER, ghi AuditLog
        var adminActor = new Actor(admin.getId(), Role.ADMIN);
        var approvedPartner = adminPartnerService.reviewPartner(
                adminActor, applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, "Giấy phép hợp lệ"),
                "127.0.0.1");
        assertThat(approvedPartner.stateLabel()).isEqualTo("ACTIVE");
        assertThat(approvedPartner.eligibleForOrders()).isFalse(); // chưa có drone APPROVED
        assertThat(applicant.getRole()).isEqualTo(Role.PARTNER);

        // Bước 6b: Admin duyệt drone -> Drone APPROVED, Partner sẵn sàng nhận đơn
        var approvedDrone = adminPartnerService.reviewDrone(
                adminActor, addedDrone.id(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, "Đạt tiêu chuẩn"),
                "127.0.0.1");
        assertThat(approvedDrone.stateLabel()).isEqualTo("APPROVED");

        var finalProfile = partnerService.getMyProfile(partnerActor);
        assertThat(finalProfile.stateLabel()).isEqualTo("ACTIVE");
        assertThat(finalProfile.eligibleForOrders()).isTrue();
        assertThat(recordedAudits).extracting(AuditLog::getAction)
                .containsExactly("PARTNER_APPROVED", "DRONE_APPROVED");
    }

    @Test
    void exceptionE1BlocksUnderageExpiredDocsDuplicateSerialAndInsufficientLicenseClass() {
        var actor = new Actor(applicant.getId(), Role.FARMER);
        String licenseKey = putPrivateKyc(applicant.getId());

        // Chưa đủ 18 tuổi
        assertThatThrownBy(() -> partnerService.submitFlightProfile(actor, validProfileRequest(
                TODAY.minusYears(17), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(1), licenseKey)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("UNDERAGE_PILOT");

        // Giấy phép đã hết hạn
        assertThatThrownBy(() -> partnerService.submitFlightProfile(actor, validProfileRequest(
                LocalDate.of(1995, 1, 1), LicenseClass.EQUIPMENT_CONTROL, TODAY, licenseKey)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("LICENSE_EXPIRED");

        // Khai hồ sơ hạng BASIC_UNDER_2KG (< 2 kg)
        partnerService.submitFlightProfile(actor, validProfileRequest(
                LocalDate.of(1995, 1, 1), LicenseClass.BASIC_UNDER_2KG, TODAY.plusYears(1), licenseKey));

        var partnerActor = new Actor(applicant.getId(), Role.PARTNER);
        String regDocKey = putPrivateKyc(applicant.getId());

        // Drone >= 2 kg bị chặn khi bằng chỉ là BASIC_UNDER_2KG
        assertThatThrownBy(() -> partnerService.addDrone(partnerActor, validDroneRequest(
                "SN-HEAVY-01", "VN-REG-01", new BigDecimal("2.00"), TODAY.plusYears(1), regDocKey)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("LICENSE_CLASS_INSUFFICIENT");

        // Drone < 2 kg được chấp nhận, nhưng trùng serial ở lần thêm kế tiếp thì bị chặn
        partnerService.addDrone(partnerActor, validDroneRequest(
                "SN-LIGHT-01", "VN-REG-02", new BigDecimal("1.80"), TODAY.plusYears(1), regDocKey));

        assertThatThrownBy(() -> partnerService.addDrone(partnerActor, validDroneRequest(
                "sn-light-01", "VN-REG-03", new BigDecimal("1.50"), TODAY.plusYears(1), regDocKey)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("DUPLICATE_DRONE_SERIAL");
    }

    @Test
    void exceptionE2RequiresRejectionReasonAndAllowsPartnerToResubmit() {
        var actor = new Actor(applicant.getId(), Role.FARMER);
        String licenseKey = putPrivateKyc(applicant.getId());
        partnerService.submitFlightProfile(actor, validProfileRequest(
                LocalDate.of(1996, 3, 15), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(2), licenseKey));

        var adminActor = new Actor(admin.getId(), Role.ADMIN);

        // Từ chối không ghi lý do -> bị chặn
        assertThatThrownBy(() -> adminPartnerService.reviewPartner(
                adminActor, applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.REJECTED, "   "),
                "127.0.0.1"))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("REJECTION_REASON_REQUIRED");

        // Từ chối có lý do -> DOC_REJECTED
        var rejected = adminPartnerService.reviewPartner(
                adminActor, applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.REJECTED, "Ảnh bằng lái bị mờ"),
                "127.0.0.1");
        assertThat(rejected.stateLabel()).isEqualTo("DOC_REJECTED");
        assertThat(rejected.verificationNote()).isEqualTo("Ảnh bằng lái bị mờ");
        assertThat(applicant.getRole()).isEqualTo(Role.PARTNER);

        // Đối tác cập nhật ảnh mới và gửi lại -> SUBMITTED, xóa ghi chú từ chối cũ
        String newLicenseKey = putPrivateKyc(applicant.getId());
        var resubmitted = partnerService.submitFlightProfile(
                new Actor(applicant.getId(), Role.PARTNER),
                validProfileRequest(LocalDate.of(1996, 3, 15), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(2), newLicenseKey));
        assertThat(resubmitted.stateLabel()).isEqualTo("SUBMITTED");
        assertThat(resubmitted.verificationNote()).isNull();
        assertThat(applicant.getRole()).isEqualTo(Role.PARTNER);
    }

    @Test
    void exceptionsE3AndE4HandleExpiryWarningsAutoSuspensionAndAdminSuspension() {
        var actor = new Actor(applicant.getId(), Role.FARMER);
        String licenseKey = putPrivateKyc(applicant.getId());
        String regDocKey = putPrivateKyc(applicant.getId());

        // Giấy phép còn 15 ngày, giấy đăng ký drone còn 10 ngày -> cả hai nằm trong ngưỡng nhắc 30 ngày
        partnerService.submitFlightProfile(actor, validProfileRequest(
                LocalDate.of(1992, 8, 20), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusDays(15), licenseKey));
        var partnerActor = new Actor(applicant.getId(), Role.PARTNER);
        var drone = partnerService.addDrone(partnerActor, validDroneRequest(
                "SN-EXP-01", "VN-EXP-01", new BigDecimal("45.0"), TODAY.plusDays(10), regDocKey));

        var adminActor = new Actor(admin.getId(), Role.ADMIN);
        adminPartnerService.reviewPartner(adminActor, applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, null), "127.0.0.1");
        adminPartnerService.reviewDrone(adminActor, drone.id(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, null), "127.0.0.1");

        // E3a: Nhắc trước 30 ngày
        var warnSweep = expiryScheduler.runDailyCheck();
        assertThat(warnSweep.expiringLicenses()).isEqualTo(1);
        assertThat(warnSweep.expiringDrones()).isEqualTo(1);

        // E4: Admin khóa đối tác vi phạm -> bắt buộc lý do -> SUSPENDED
        var suspended = adminPartnerService.updateOperationalStatus(
                adminActor, applicant.getId(),
                new AdminPartnerDtos.UpdateOperationalStatusRequest(OperationalStatus.SUSPENDED, "Hủy đơn nhiều lần"),
                "127.0.0.1");
        assertThat(suspended.stateLabel()).isEqualTo("SUSPENDED");
        assertThat(suspended.eligibleForOrders()).isFalse();

        // Mở khóa lại, sau đó tua thời gian qua hạn của cả giấy phép và giấy đăng ký drone (E3b)
        adminPartnerService.updateOperationalStatus(
                adminActor, applicant.getId(),
                new AdminPartnerDtos.UpdateOperationalStatusRequest(OperationalStatus.ACTIVE, "Đã khắc phục"),
                "127.0.0.1");

        Clock futureClock = Clock.fixed(Instant.parse("2027-01-15T03:00:00Z"), ZoneOffset.UTC);
        PartnerDocumentExpiryScheduler futureScheduler = new PartnerDocumentExpiryScheduler(
                documents, partners, drones, notifications, auditLogs, futureClock);
        var expiredSweep = futureScheduler.runDailyCheck();
        assertThat(expiredSweep.expiredLicenses()).isEqualTo(1);
        assertThat(expiredSweep.expiredDrones()).isEqualTo(1);

        assertThat(profileStore.get(applicant.getId()).getOperationalStatus()).isEqualTo(OperationalStatus.SUSPENDED);
        assertThat(droneStore.get(drone.id()).getStatus()).isEqualTo(DroneStatus.INACTIVE);
    }

    @Test
    void enforces403OnForeignDroneAccessAndSupportsOptionalFlightPermit() {
        var actorA = new Actor(applicant.getId(), Role.FARMER);
        String licenseKeyA = putPrivateKyc(applicant.getId());
        String permitKeyA = putPrivateKyc(applicant.getId());
        String regDocKeyA = putPrivateKyc(applicant.getId());

        String polygonGeoJson = "{\"type\":\"Polygon\",\"coordinates\":[[[105.70,10.00],[105.80,10.00],[105.80,10.10],[105.70,10.10],[105.70,10.00]]]}";
        var profileWithPermit = partnerService.submitFlightProfile(actorA, new PartnerDtos.SubmitFlightProfileRequest(
                "Đội bay Mekong",
                "0901234567",
                LocalDate.of(1996, 6, 15),
                "UAV-VN-2026-999",
                LicenseClass.EQUIPMENT_CONTROL,
                LocalDate.of(2025, 1, 1),
                TODAY.plusYears(2),
                licenseKeyA,
                "Cục Tác chiến",
                10.0500,
                105.7500,
                new BigDecimal("25.0"),
                polygonGeoJson,
                "Cần Thơ",
                "Ninh Kiều, Cần Thơ",
                "GPB-2026-001",
                TODAY.plusMonths(6),
                permitKeyA
        ));
        assertThat(profileWithPermit.flightPermit()).isNotNull();
        assertThat(profileWithPermit.flightPermit().documentNo()).isEqualTo("GPB-2026-001");
        assertThat(profileWithPermit.serviceAreaGeojson()).isEqualTo(polygonGeoJson);

        var partnerActorA = new Actor(applicant.getId(), Role.PARTNER);
        var droneA = partnerService.addDrone(partnerActorA, validDroneRequest(
                "SN-OWN-001", "VN-OWN-001", new BigDecimal("50.0"), TODAY.plusYears(1), regDocKeyA));

        // Đối tác B cố tình xem hoặc sửa drone của Đối tác A -> trả đúng 403 FORBIDDEN
        User userB = new User(UUID.randomUUID(), Role.PARTNER, "Đối tác B", "0908887777", "b@agridrone.vn", FIXED_NOW);
        userB.approveKyc(admin, "Duyệt KYC", FIXED_NOW);
        userStore.put(userB.getId(), userB);
        partnerService.submitFlightProfile(
                new Actor(userB.getId(), Role.FARMER),
                new PartnerDtos.SubmitFlightProfileRequest(
                        "Đội bay Hậu Giang",
                        "0908887777",
                        LocalDate.of(1995, 2, 10),
                        "UAV-VN-2026-777",
                        LicenseClass.EQUIPMENT_CONTROL,
                        LocalDate.of(2025, 1, 1),
                        TODAY.plusYears(2),
                        putPrivateKyc(userB.getId()),
                        "Cục Tác chiến",
                        9.7800,
                        105.4700,
                        new BigDecimal("20.0"),
                        null,
                        "Hậu Giang",
                        "Vị Thanh, Hậu Giang"
                ));

        var partnerActorB = new Actor(userB.getId(), Role.PARTNER);
        assertThatThrownBy(() -> partnerService.getMyDrone(partnerActorB, droneA.id()))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException apiEx = (ApiException) ex;
                    assertThat(apiEx.getStatus().value()).isEqualTo(403);
                    assertThat(apiEx.getCode()).isEqualTo("FORBIDDEN_DRONE_ACCESS");
                });

        assertThatThrownBy(() -> partnerService.updateDrone(partnerActorB, droneA.id(), validDroneRequest(
                "SN-OWN-001", "VN-OWN-001", new BigDecimal("50.0"), TODAY.plusYears(1), putPrivateKyc(userB.getId()))))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException apiEx = (ApiException) ex;
                    assertThat(apiEx.getStatus().value()).isEqualTo(403);
                    assertThat(apiEx.getCode()).isEqualTo("FORBIDDEN_DRONE_ACCESS");
                });
    }

    @Test
    void supportsPerCropDroneCapabilitiesAndAdminPerCropReview() {
        var actor = new Actor(applicant.getId(), Role.FARMER);
        String licenseKey = putPrivateKyc(applicant.getId());
        String regDocKey = putPrivateKyc(applicant.getId());

        partnerService.submitFlightProfile(actor, validProfileRequest(
                LocalDate.of(1996, 6, 15), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(2), licenseKey));

        var partnerActor = new Actor(applicant.getId(), Role.PARTNER);
        var duplicateCropReq = new PartnerDtos.SubmitDroneRequest(
                "DJI", "Agras T50", "SN-CROP-DUP", "VN-CROP-DUP", TODAY.plusYears(1), regDocKey,
                "T50-Dup", new BigDecimal("92.5"), new BigDecimal("40.0"),
                new BigDecimal("9.0"), new BigDecimal("21.0"),
                "https://cdn.agridrone.vn/photos/t50.jpg",
                List.of(
                        new PartnerDtos.CropCapabilityInput(DroneCropType.RICE, new BigDecimal("9.0"), new BigDecimal("21.0")),
                        new PartnerDtos.CropCapabilityInput(DroneCropType.RICE, new BigDecimal("8.0"), new BigDecimal("18.0"))
                )
        );
        assertThatThrownBy(() -> partnerService.addDrone(partnerActor, duplicateCropReq))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("DUPLICATE_DRONE_CROP");

        var cropReq = new PartnerDtos.SubmitDroneRequest(
                "DJI", "Agras T50", "SN-CROP-01", "VN-CROP-01", TODAY.plusYears(1), regDocKey,
                "T50-Crops", new BigDecimal("92.5"), new BigDecimal("40.0"),
                new BigDecimal("9.0"), new BigDecimal("21.0"),
                "https://cdn.agridrone.vn/photos/t50.jpg",
                List.of(
                        new PartnerDtos.CropCapabilityInput(DroneCropType.RICE, new BigDecimal("9.0"), new BigDecimal("21.0")),
                        new PartnerDtos.CropCapabilityInput(DroneCropType.DURIAN, new BigDecimal("4.5"), new BigDecimal("6.5"))
                )
        );
        var added = partnerService.addDrone(partnerActor, cropReq);
        assertThat(added.crops()).hasSize(2);
        assertThat(added.crops()).extracting(PartnerDtos.CropCapabilityResponse::state)
                .containsExactly("SUBMITTED", "SUBMITTED");

        var adminActor = new Actor(admin.getId(), Role.ADMIN);
        // Từ chối cây DURIAN không nhập lý do -> bị chặn
        assertThatThrownBy(() -> adminPartnerService.reviewDroneCrop(
                adminActor, added.id(), DroneCropType.DURIAN,
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.REJECTED, "  "),
                "127.0.0.1"))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("REJECTION_REASON_REQUIRED");

        // Từ chối cây DURIAN có lý do -> chỉ DURIAN bị DOC_REJECTED, RICE vẫn SUBMITTED
        var afterRejectDurian = adminPartnerService.reviewDroneCrop(
                adminActor, added.id(), DroneCropType.DURIAN,
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.REJECTED, "Bề rộng phun sầu riêng chưa phù hợp tán cây"),
                "127.0.0.1");
        assertThat(afterRejectDurian.crops())
                .filteredOn(c -> c.cropType() == DroneCropType.DURIAN)
                .singleElement()
                .satisfies(c -> {
                    assertThat(c.state()).isEqualTo("DOC_REJECTED");
                    assertThat(c.reviewNote()).isEqualTo("Bề rộng phun sầu riêng chưa phù hợp tán cây");
                });
        assertThat(afterRejectDurian.crops())
                .filteredOn(c -> c.cropType() == DroneCropType.RICE)
                .singleElement()
                .extracting(PartnerDtos.CropCapabilityResponse::state)
                .isEqualTo("SUBMITTED");

        // Duyệt cây RICE -> APPROVED
        var afterApproveRice = adminPartnerService.reviewDroneCrop(
                adminActor, added.id(), DroneCropType.RICE,
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, null),
                "127.0.0.1");
        assertThat(afterApproveRice.crops())
                .filteredOn(c -> c.cropType() == DroneCropType.RICE)
                .singleElement()
                .extracting(PartnerDtos.CropCapabilityResponse::state)
                .isEqualTo("APPROVED");

        assertThat(recordedAudits).extracting(AuditLog::getAction)
                .contains("DRONE_CROP_REJECTED", "DRONE_CROP_APPROVED");
    }

    private String putPrivateKyc(UUID ownerId) {
        String key = StorageKeys.kycKey(ownerId, "image/jpeg");
        storage.put(ObjectStorage.Visibility.PRIVATE, key, new byte[]{1, 2, 3}, "image/jpeg");
        return key;
    }

    @Test
    void sameUserFarmerWithApprovedKycCanUpgradeToPartnerWithOwnCccdAndRejectsMismatch() {
        String ownCccd = "092098001234";
        applicant.submitKyc("Nguyễn Văn A", ownCccd, putPrivateKyc(applicant.getId()),
                putPrivateKyc(applicant.getId()), putPrivateKyc(applicant.getId()), FIXED_NOW);
        applicant.approveKyc(admin, "KYC đã duyệt", FIXED_NOW);

        String licenseKey = putPrivateKyc(applicant.getId());
        var reqWithOwnCccd = new PartnerDtos.SubmitFlightProfileRequest(
                "Đội bay Mekong",
                "0901234567",
                LocalDate.of(1992, 5, 10),
                "UAV-VN-2026-991",
                LicenseClass.EQUIPMENT_CONTROL,
                LocalDate.of(2025, 1, 1),
                TODAY.plusYears(2),
                licenseKey,
                "Cục Tác chiến",
                10.0452,
                105.7469,
                new BigDecimal("35.0"),
                null,
                "Cần Thơ",
                "Ninh Kiều, Cần Thơ",
                null,
                null,
                null,
                ownCccd
        );

        // Cùng tài khoản Partner -> nộp hồ sơ bay với chính CCCD của mình phải thành công, giữ nguyên role PARTNER
        var registered = partnerService.submitFlightProfile(new Actor(applicant.getId(), Role.PARTNER), reqWithOwnCccd);
        assertThat(registered.registered()).isTrue();
        assertThat(registered.stateLabel()).isEqualTo("SUBMITTED");
        assertThat(applicant.getRole()).isEqualTo(Role.PARTNER);

        // Tài khoản FARMER không thể nộp hồ sơ đối tác (vai trò cố định từ lúc đăng ký)
        User pureFarmer = new User(UUID.randomUUID(), Role.FARMER, "Khách Hàng", "0907776666", "farmer@agridrone.vn", FIXED_NOW);
        pureFarmer.approveKyc(admin, "KYC đã duyệt", FIXED_NOW);
        userStore.put(pureFarmer.getId(), pureFarmer);
        assertThatThrownBy(() -> partnerService.submitFlightProfile(
                new Actor(pureFarmer.getId(), Role.FARMER),
                validProfileRequest(LocalDate.of(1992, 5, 10), LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(2), putPrivateKyc(pureFarmer.getId()))))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("FARMER_CANNOT_REGISTER_PARTNER");
        assertThat(pureFarmer.getRole()).isEqualTo(Role.FARMER);

        // Cùng tài khoản nhưng gửi CCCD khác với CCCD đã duyệt -> 400 KYC_ID_NUMBER_MISMATCH
        var reqWithDifferentCccd = new PartnerDtos.SubmitFlightProfileRequest(
                "Đội bay Mekong",
                "0901234567",
                LocalDate.of(1992, 5, 10),
                "UAV-VN-2026-991",
                LicenseClass.EQUIPMENT_CONTROL,
                LocalDate.of(2025, 1, 1),
                TODAY.plusYears(2),
                licenseKey,
                "Cục Tác chiến",
                10.0452,
                105.7469,
                new BigDecimal("35.0"),
                null,
                "Cần Thơ",
                "Ninh Kiều, Cần Thơ",
                null,
                null,
                null,
                "092098009999"
        );
        assertThatThrownBy(() -> partnerService.submitFlightProfile(
                new Actor(applicant.getId(), Role.PARTNER), reqWithDifferentCccd))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("KYC_ID_NUMBER_MISMATCH");
    }

    @Test
    void differentUserUsingExistingCccdIsBlockedWithDuplicateIdNumber() {
        String userACccd = "092098001234";
        applicant.submitKyc("Nguyễn Văn A", userACccd, putPrivateKyc(applicant.getId()),
                putPrivateKyc(applicant.getId()), putPrivateKyc(applicant.getId()), FIXED_NOW);
        applicant.approveKyc(admin, "KYC đã duyệt", FIXED_NOW);

        User userB = new User(UUID.randomUUID(), Role.PARTNER, "Trần Văn B", "0907778889", "b@agridrone.vn", FIXED_NOW);
        userB.approveKyc(admin, "KYC giả định chưa có số CCCD", FIXED_NOW);
        userStore.put(userB.getId(), userB);

        String licenseKeyB = putPrivateKyc(userB.getId());
        var reqWithUserACccd = new PartnerDtos.SubmitFlightProfileRequest(
                "Đội bay B",
                "0907778889",
                LocalDate.of(1993, 6, 15),
                "UAV-VN-2026-992",
                LicenseClass.EQUIPMENT_CONTROL,
                LocalDate.of(2025, 1, 1),
                TODAY.plusYears(2),
                licenseKeyB,
                "Cục Tác chiến",
                10.0452,
                105.7469,
                new BigDecimal("25.0"),
                null,
                "Cần Thơ",
                "Ô Môn, Cần Thơ",
                null,
                null,
                null,
                userACccd
        );

        assertThatThrownBy(() -> partnerService.submitFlightProfile(
                new Actor(userB.getId(), Role.PARTNER), reqWithUserACccd))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("DUPLICATE_ID_NUMBER");
    }

    /** M02 bước 14.2 - 14.4: giấy cũ vẫn dùng trong lúc chờ, duyệt thì thay, kể cả khi gia hạn giữ nguyên số. */
    @Test
    void newLicenseWaitsNextToTheOldOneAndReplacesItWhenApproved() {
        PartnerProfile profile = approvedPilot(TODAY.plusMonths(2));
        PartnerDocument old = docStore.values().iterator().next();
        var matching = new PartnerMatchingService(partners, documents, drones, null, null, null, new ObjectMapper());

        var sent = submitLicense("UAV-VN-2026-888", TODAY.plusYears(3));
        assertThat(sent.verificationStatus()).isEqualTo(VerificationStatus.APPROVED);
        assertThat(sent.license().expiryDate()).isEqualTo(TODAY.plusMonths(2));
        assertThat(sent.licenseUpdate().reviewStatus()).isEqualTo(DocumentReviewStatus.PENDING);
        assertThat(sent.licenseUpdate().expiryDate()).isEqualTo(TODAY.plusYears(3));
        assertThat(matching.hasValidLicenseOnDate(applicant.getId(), TODAY.plusMonths(1))).isTrue();
        assertThat(matching.hasValidLicenseOnDate(applicant.getId(), TODAY.plusMonths(6))).isFalse();

        reviewDocument(profile, sent.licenseUpdate().documentId(), ReviewDecision.APPROVED, null);
        var after = partnerService.getMyProfile(pilot());
        assertThat(after.license().expiryDate()).isEqualTo(TODAY.plusYears(3));
        assertThat(after.license().reviewStatus()).isEqualTo(DocumentReviewStatus.APPROVED);
        assertThat(after.licenseUpdate()).isNull();
        assertThat(old.getDeletedAt()).isNotNull();
        assertThat(matching.hasValidLicenseOnDate(applicant.getId(), TODAY.plusMonths(6))).isTrue();
        assertThat(recordedAudits).extracting(AuditLog::getAction).contains("PARTNER_LICENSE_APPROVED");
        assertThat(recordedNotifications).extracting(Notification::getType).contains("PARTNER_LICENSE_APPROVED");

        assertThatThrownBy(() -> reviewDocument(profile, sent.licenseUpdate().documentId(), ReviewDecision.APPROVED, null))
                .extracting("code").isEqualTo("SUBMISSION_ALREADY_REVIEWED");
    }

    @Test
    void rejectedNewLicenseKeepsTheOldOneAndShowsTheReason() {
        PartnerProfile profile = approvedPilot(TODAY.plusMonths(2));
        UUID newId = submitLicense("UAV-NEW-1", TODAY.plusYears(3)).licenseUpdate().documentId();
        assertThatThrownBy(() -> reviewDocument(profile, newId, ReviewDecision.REJECTED, " "))
                .extracting("code").isEqualTo("REJECTION_REASON_REQUIRED");
        reviewDocument(profile, newId, ReviewDecision.REJECTED, "Ảnh mờ");

        var me = partnerService.getMyProfile(pilot());
        assertThat(me.stateLabel()).isEqualTo("ACTIVE");
        assertThat(me.license().documentNo()).isEqualTo("UAV-VN-2026-888");
        assertThat(me.license().reviewStatus()).isEqualTo(DocumentReviewStatus.APPROVED);
        assertThat(me.licenseUpdate().reviewNote()).isEqualTo("Ảnh mờ");

        // Gửi lại, sửa lần nữa: vẫn chỉ có một giấy chờ duyệt. Nhập lại đúng giấy cũ thì bỏ giấy đang chờ.
        var first = submitLicense("UAV-NEW-2", TODAY.plusYears(3));
        var second = submitLicense("UAV-NEW-3", TODAY.plusYears(3));
        assertThat(second.licenseUpdate().documentId()).isEqualTo(first.licenseUpdate().documentId());
        assertThat(second.licenseUpdate().documentNo()).isEqualTo("UAV-NEW-3");
        var withdrawn = partnerService.submitFlightProfile(pilot(), currentRequest);
        assertThat(withdrawn.stateLabel()).isEqualTo("ACTIVE");
        assertThat(docStore.values()).filteredOn(d -> d.getDeletedAt() == null
                && d.getReviewStatus() == DocumentReviewStatus.PENDING).isEmpty();
    }

    /** Người dùng chọn 31/12/2026: đổi thông tin hồ sơ vẫn phải duyệt lại; giấy đã duyệt thì không bị đụng tới. */
    @Test
    void changingProfileInfoStillNeedsReviewButNeverDropsTheApprovedLicense() {
        PartnerProfile profile = approvedPilot(TODAY.plusMonths(2));
        assertThat(partnerService.submitFlightProfile(pilot(), currentRequest).stateLabel()).isEqualTo("ACTIVE");

        var changed = partnerService.submitFlightProfile(pilot(), withPhone(currentRequest, "0911222333"));
        assertThat(changed.stateLabel()).isEqualTo("SUBMITTED");
        assertThat(changed.license().reviewStatus()).isEqualTo(DocumentReviewStatus.APPROVED);

        adminPartnerService.reviewPartner(new Actor(admin.getId(), Role.ADMIN), applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.REJECTED, "Sai số"), null);
        assertThat(partnerService.getMyProfile(pilot()).license().reviewStatus()).isEqualTo(DocumentReviewStatus.APPROVED);

        // Đổi cả hồ sơ lẫn giấy phép: một lần duyệt hồ sơ duyệt luôn giấy mới.
        currentRequest = withPhone(currentRequest, "0911222444");
        submitLicense("UAV-NEW-1", TODAY.plusYears(3));
        adminPartnerService.reviewPartner(new Actor(admin.getId(), Role.ADMIN), applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, null), null);
        var me = partnerService.getMyProfile(pilot());
        assertThat(me.stateLabel()).isEqualTo("ACTIVE");
        assertThat(me.license().documentNo()).isEqualTo("UAV-NEW-1");
        assertThat(me.licenseUpdate()).isNull();
        assertThat(profile.getContactPhone()).isEqualTo("0911222444");
    }

    @Test
    void approvedRenewalReopensOnlyAPilotSuspendedForAnExpiredLicense() {
        PartnerProfile profile = approvedPilot(TODAY.plusDays(5));
        UUID renewal = submitLicense("UAV-NEW-1", TODAY.plusYears(3)).licenseUpdate().documentId();
        now = FIXED_NOW.plus(java.time.Duration.ofDays(10));
        assertThat(expiryScheduler.runDailyCheck().expiredLicenses()).isEqualTo(1);
        assertThat(profile.getOperationalStatus()).isEqualTo(OperationalStatus.SUSPENDED);
        assertThat(partnerService.getMyProfile(pilot()).licenseUpdate().documentId()).isEqualTo(renewal);
        reviewDocument(profile, renewal, ReviewDecision.APPROVED, null);
        assertThat(partnerService.getMyProfile(pilot()).stateLabel()).isEqualTo("ACTIVE");

        adminPartnerService.updateOperationalStatus(new Actor(admin.getId(), Role.ADMIN), applicant.getId(),
                new AdminPartnerDtos.UpdateOperationalStatusRequest(OperationalStatus.SUSPENDED, "Vi phạm"), null);
        UUID another = submitLicense("UAV-NEW-2", TODAY.plusYears(4)).licenseUpdate().documentId();
        reviewDocument(profile, another, ReviewDecision.APPROVED, null);
        assertThat(profile.getOperationalStatus()).isEqualTo(OperationalStatus.SUSPENDED);
    }

    @Test
    void expiredPendingLicenseDoesNotSuspendAPilotWhoseLicenseIsStillValid() {
        PartnerProfile profile = approvedPilot(TODAY.plusYears(1));
        UUID shorter = submitLicense("UAV-NEW-1", TODAY.plusDays(3)).licenseUpdate().documentId();
        now = FIXED_NOW.plus(java.time.Duration.ofDays(10));
        assertThat(expiryScheduler.runDailyCheck().expiredLicenses()).isZero();
        assertThat(profile.getOperationalStatus()).isEqualTo(OperationalStatus.ACTIVE);
        assertThatThrownBy(() -> reviewDocument(profile, shorter, ReviewDecision.APPROVED, null))
                .extracting("code").isEqualTo("LICENSE_EXPIRED");
    }

    @Test
    void flightPermitOfAnApprovedPilotIsReviewedAlone() {
        PartnerProfile profile = approvedPilot(TODAY.plusYears(1));
        var r = currentRequest;
        var sent = partnerService.submitFlightProfile(pilot(), new PartnerDtos.SubmitFlightProfileRequest(
                r.displayName(), r.contactPhone(), r.dateOfBirth(), r.licenseNo(), r.licenseClass(), r.licenseIssuedDate(),
                r.licenseExpiryDate(), r.licenseStorageKey(), r.issuingAuthority(), r.baseLat(), r.baseLng(),
                r.serviceRadiusKm(), r.serviceAreaGeojson(), r.province(), r.addressText(),
                "GPB-01", TODAY.plusMonths(6), putPrivateKyc(applicant.getId())));
        assertThat(sent.stateLabel()).isEqualTo("ACTIVE");
        assertThat(sent.flightPermit().reviewStatus()).isEqualTo(DocumentReviewStatus.PENDING);
        reviewDocument(profile, sent.flightPermit().documentId(), ReviewDecision.APPROVED, null);
        assertThat(partnerService.getMyProfile(pilot()).flightPermit().reviewStatus()).isEqualTo(DocumentReviewStatus.APPROVED);
        assertThat(recordedAudits).extracting(AuditLog::getAction).contains("PARTNER_FLIGHT_PERMIT_APPROVED");
    }

    /** M02 bước 9.1: tuổi tính theo ngày sinh trên CCCD, không theo ngày phi công nhập. */
    @Test
    void dateOfBirthComesFromTheIdCard() {
        setIdCardBirthDate(LocalDate.of(1995, 5, 10));
        var me = partnerService.submitFlightProfile(pilot(), validProfileRequest(LocalDate.of(1990, 1, 1),
                LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(1), putPrivateKyc(applicant.getId())));
        assertThat(me.dateOfBirth()).isEqualTo(LocalDate.of(1995, 5, 10));

        setIdCardBirthDate(TODAY.minusYears(17));
        assertThatThrownBy(() -> partnerService.submitFlightProfile(pilot(), validProfileRequest(LocalDate.of(1990, 1, 1),
                LicenseClass.EQUIPMENT_CONTROL, TODAY.plusYears(1), putPrivateKyc(applicant.getId()))))
                .extracting("code").isEqualTo("UNDERAGE_PILOT");
    }

    private PartnerDtos.SubmitFlightProfileRequest currentRequest;

    private Actor pilot() {
        return new Actor(applicant.getId(), Role.PARTNER);
    }

    private PartnerProfile approvedPilot(LocalDate licenseExpiry) {
        currentRequest = validProfileRequest(LocalDate.of(1995, 5, 10), LicenseClass.EQUIPMENT_CONTROL,
                licenseExpiry, putPrivateKyc(applicant.getId()));
        partnerService.submitFlightProfile(pilot(), currentRequest);
        adminPartnerService.reviewPartner(new Actor(admin.getId(), Role.ADMIN), applicant.getId(),
                new AdminPartnerDtos.ReviewRequest(ReviewDecision.APPROVED, null), null);
        return profileStore.get(applicant.getId());
    }

    private PartnerDtos.PartnerMeResponse submitLicense(String number, LocalDate expiry) {
        now = now.plusSeconds(60);
        var r = currentRequest;
        return partnerService.submitFlightProfile(pilot(), new PartnerDtos.SubmitFlightProfileRequest(
                r.displayName(), r.contactPhone(), r.dateOfBirth(), number, r.licenseClass(), r.licenseIssuedDate(),
                expiry, putPrivateKyc(applicant.getId()), r.issuingAuthority(), r.baseLat(), r.baseLng(),
                r.serviceRadiusKm(), r.serviceAreaGeojson(), r.province(), r.addressText()));
    }

    private static PartnerDtos.SubmitFlightProfileRequest withPhone(PartnerDtos.SubmitFlightProfileRequest r, String phone) {
        return new PartnerDtos.SubmitFlightProfileRequest(
                r.displayName(), phone, r.dateOfBirth(), r.licenseNo(), r.licenseClass(), r.licenseIssuedDate(),
                r.licenseExpiryDate(), r.licenseStorageKey(), r.issuingAuthority(), r.baseLat(), r.baseLng(),
                r.serviceRadiusKm(), r.serviceAreaGeojson(), r.province(), r.addressText());
    }

    private void reviewDocument(PartnerProfile profile, UUID documentId, ReviewDecision decision, String reason) {
        adminPartnerService.reviewDocument(new Actor(admin.getId(), Role.ADMIN), profile, documentId,
                new AdminPartnerDtos.ReviewRequest(decision, reason), null);
    }

    private void setIdCardBirthDate(LocalDate date) {
        applicant.recordKycSubmissionDraft("Nguyễn Văn A", "092098001234", "f", "b", "s", date, FIXED_NOW);
        applicant.approveKyc(admin, null, FIXED_NOW);
    }

    private static PartnerDtos.SubmitFlightProfileRequest validProfileRequest(
            LocalDate dob, LicenseClass licenseClass, LocalDate expiry, String storageKey) {
        return new PartnerDtos.SubmitFlightProfileRequest(
                "Đội bay Mekong",
                "0901234567",
                dob,
                "UAV-VN-2026-888",
                licenseClass,
                LocalDate.of(2025, 1, 1),
                expiry,
                storageKey,
                "Cục Tác chiến",
                10.0452,
                105.7469,
                new BigDecimal("35.0"),
                null,
                "Cần Thơ",
                "Ninh Kiều, Cần Thơ"
        );
    }

    private static PartnerDtos.SubmitDroneRequest validDroneRequest(
            String serial, String regNo, BigDecimal takeoffKg, LocalDate regExpiry, String regDocKey) {
        return new PartnerDtos.SubmitDroneRequest(
                "DJI",
                "Agras T50",
                serial,
                regNo,
                regExpiry,
                regDocKey,
                "T50-Mekong-1",
                takeoffKg,
                new BigDecimal("40.0"),
                new BigDecimal("9.0"),
                new BigDecimal("21.0"),
                "https://cdn.agridrone.vn/photos/t50.jpg"
        );
    }

    private static final class InMemoryStorage implements ObjectStorage {
        private final Map<String, StoredObject> objects = new HashMap<>();

        @Override
        public void put(Visibility visibility, String key, byte[] bytes, String contentType) {
            objects.put(visibility + ":" + key, new StoredObject(bytes, contentType));
        }

        @Override
        public Optional<StoredObject> get(Visibility visibility, String key) {
            return Optional.ofNullable(objects.get(visibility + ":" + key));
        }

        @Override
        public boolean exists(Visibility visibility, String key) {
            return objects.containsKey(visibility + ":" + key);
        }

        @Override
        public void delete(Visibility visibility, String key) {
            objects.remove(visibility + ":" + key);
        }

        @Override
        public String publicUrl(String key) {
            return "https://example.supabase.co/storage/v1/object/public/agridrone-public/" + key;
        }

        @Override
        public String createSignedUrl(Visibility visibility, String key, int expiresInSeconds) {
            return "https://example.supabase.co/storage/v1/object/sign/agridrone-kyc/" + key + "?token=test";
        }
    }
}
