package com.droneapp.iam;

import com.droneapp.module.admin.service.AdminUserService;
import com.droneapp.module.iam.dto.KycDtos;
import com.droneapp.module.iam.dto.UserProfileDtos;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.JwtUserProvisioningService;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.FaceVerificationService;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.shared.config.BootstrapAdminProperties;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

import java.text.Normalizer;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class UserProvisioningAndKycTest {
    private static final Instant NOW = Instant.parse("2026-12-22T03:00:00Z");

    private UserRepository users;
    private PartnerProfileRepository partners;
    private AuditLogRepository auditLogs;
    private NotificationRepository notifications;
    private InMemoryStorage storage;

    private final Map<UUID, User> userStore = new HashMap<>();
    private final List<AuditLog> recordedAudits = new ArrayList<>();

    private JwtUserProvisioningService provisioning;
    private UserService userService;
    private AdminUserService adminUserService;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        users = mock(UserRepository.class);
        partners = mock(PartnerProfileRepository.class);
        auditLogs = mock(AuditLogRepository.class);
        notifications = mock(NotificationRepository.class);
        storage = new InMemoryStorage();

        when(users.findById(any())).thenAnswer(inv -> {
            synchronized (userStore) {
                return Optional.ofNullable(userStore.get(inv.<UUID>getArgument(0)));
            }
        });
        when(users.lockById(any())).thenAnswer(inv -> {
            synchronized (userStore) {
                return Optional.ofNullable(userStore.get(inv.<UUID>getArgument(0)));
            }
        });
        when(users.saveAndFlush(any())).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            synchronized (userStore) {
                userStore.put(u.getId(), u);
            }
            return u;
        });
        when(users.insertIfAbsent(any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
                .thenAnswer(inv -> {
                    UUID id = inv.getArgument(0);
                    String fullName = inv.getArgument(1);
                    String phone = inv.getArgument(2);
                    String email = inv.getArgument(3);
                    Role role = Role.valueOf(inv.getArgument(4));
                    KycStatus kycStatus = KycStatus.valueOf(inv.getArgument(5));
                    String kycNote = inv.getArgument(6);
                    Instant kycReviewedAt = inv.getArgument(8);
                    Instant now = inv.getArgument(9);
                    synchronized (userStore) {
                        if (userStore.containsKey(id)) {
                            return 0;
                        }
                        boolean duplicateEmail = email != null && userStore.values().stream()
                                .anyMatch(u -> email.equalsIgnoreCase(u.getEmail()));
                        boolean duplicatePhone = phone != null && userStore.values().stream()
                                .anyMatch(u -> phone.equals(u.getPhone()) && u.getRole() == role);
                        if (duplicateEmail || duplicatePhone) {
                            return 0;
                        }
                        User created = new User(id, role, fullName, phone, email, now);
                        created.recordLogin(now);
                        if (kycStatus == KycStatus.APPROVED) {
                            created.approveKyc(created, kycNote, kycReviewedAt != null ? kycReviewedAt : now);
                        }
                        userStore.put(id, created);
                        return 1;
                    }
                });
        when(users.existsByPhoneAndRoleAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> {
            synchronized (userStore) {
                return userStore.values().stream().anyMatch(u ->
                        inv.getArgument(0).equals(u.getPhone()) && u.getRole() == inv.getArgument(1));
            }
        });
        when(users.existsByPhoneAndRoleAndIdNotAndDeletedAtIsNull(any(), any(), any())).thenAnswer(inv ->
                userStore.values().stream().anyMatch(u -> inv.getArgument(0).equals(u.getPhone())
                        && u.getRole() == inv.getArgument(1) && !u.getId().equals(inv.getArgument(2))));
        when(users.findByEmailIgnoreCaseAndDeletedAtIsNull(any())).thenAnswer(inv -> {
            String email = inv.getArgument(0);
            synchronized (userStore) {
                return userStore.values().stream()
                        .filter(u -> email != null && email.equalsIgnoreCase(u.getEmail()))
                        .findFirst();
            }
        });
        when(users.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusNot(any(), any(), any()))
                .thenAnswer(inv -> {
                    String idNo = inv.getArgument(0);
                    UUID excludeId = inv.getArgument(1);
                    KycStatus excluded = inv.getArgument(2);
                    return userStore.values().stream()
                            .anyMatch(u -> !u.getId().equals(excludeId)
                                    && idNo.equalsIgnoreCase(u.getKycIdNumber())
                                    && u.getKycStatus() != excluded);
                });
        when(users.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusIn(any(), any(), any()))
                .thenAnswer(inv -> {
                    String idNo = inv.getArgument(0);
                    UUID excludeId = inv.getArgument(1);
                    Collection<KycStatus> statuses = inv.getArgument(2);
                    return userStore.values().stream()
                            .anyMatch(u -> !u.getId().equals(excludeId)
                                    && idNo.equalsIgnoreCase(u.getKycIdNumber())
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
                                    && idNo.equalsIgnoreCase(u.getKycIdNumber())
                                    && statuses.contains(u.getKycStatus()));
                });
        when(partners.findById(any())).thenReturn(Optional.empty());
        when(auditLogs.save(any())).thenAnswer(inv -> {
            AuditLog l = inv.getArgument(0);
            recordedAudits.add(l);
            return l;
        });
        when(notifications.save(any())).thenAnswer(inv -> inv.getArgument(0));

        provisioning = new JwtUserProvisioningService(
                users, new BootstrapAdminProperties("+84912345678", "AgriDrone Admin"), clock);
        userService = new UserService(users, partners, storage, clock);
        adminUserService = new AdminUserService(users, userService, auditLogs, notifications, clock);
    }

    @Test
    void firstSupabaseLoginAutoProvisionsFarmerOrBootstrapAdmin() {
        UUID farmerId = UUID.randomUUID();
        Jwt farmerJwt = Jwt.withTokenValue("tok-1")
                .header("alg", "ES256")
                .subject(farmerId.toString())
                .claim("email", "farmer@agridrone.vn")
                .claim("user_metadata", Map.of("full_name", "Lê Nguyễn"))
                .build();

        User farmer = provisioning.resolveOrProvision(farmerId, farmerJwt);
        assertThat(farmer.getRole()).isEqualTo(Role.FARMER);
        assertThat(farmer.getKycStatus()).isEqualTo(KycStatus.UNSUBMITTED);
        assertThat(farmer.getFullName()).isEqualTo("Lê Nguyễn");

        UUID adminId = UUID.randomUUID();
        Jwt adminJwt = Jwt.withTokenValue("tok-2")
                .header("alg", "ES256")
                .subject(adminId.toString())
                .claim("phone", "84912345678")
                .build();

        User admin = provisioning.resolveOrProvision(adminId, adminJwt);
        assertThat(admin.getRole()).isEqualTo(Role.ADMIN);
        assertThat(admin.isKycApproved()).isTrue();
    }

    @Test
    void concurrentFirstLoginProvisionsOnceWithoutErrors() throws Exception {
        UUID sharedUserId = UUID.randomUUID();
        Jwt jwt = Jwt.withTokenValue("tok-concurrent")
                .header("alg", "ES256")
                .subject(sharedUserId.toString())
                .claim("email", "race@agridrone.vn")
                .claim("user_metadata", Map.of("full_name", "Nông Dân Mới"))
                .build();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        try {
            Future<User> f1 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return provisioning.resolveOrProvision(sharedUserId, jwt);
            });
            Future<User> f2 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return provisioning.resolveOrProvision(sharedUserId, jwt);
            });

            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();

            User u1 = f1.get(5, TimeUnit.SECONDS);
            User u2 = f2.get(5, TimeUnit.SECONDS);

            assertThat(u1.getId()).isEqualTo(sharedUserId);
            assertThat(u2.getId()).isEqualTo(sharedUserId);
            assertThat(u1.getEmail()).isEqualTo("race@agridrone.vn");
            assertThat(u2.getEmail()).isEqualTo("race@agridrone.vn");
            assertThat(userStore).containsOnlyKeys(sharedUserId);
            verify(users, never()).saveAndFlush(any());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void kycSubmissionAndAdminReviewLifecycleRecordsAuditLogs() {
        UUID userId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        User user = new User(userId, Role.FARMER, null, "+84901112222", null, NOW);
        User admin = new User(adminId, Role.ADMIN, "Admin", "+84909999999", null, NOW);
        userStore.put(userId, user);
        userStore.put(adminId, admin);

        String front = putKyc(userId);
        String back = putKyc(userId);
        String selfie = putKyc(userId);

        var submitted = userService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Lê Văn B", "092098001234", null, front, back, selfie));
        assertThat(submitted.kycStatus()).isEqualTo(KycStatus.PENDING);
        assertThat(submitted.fullName()).isEqualTo("Lê Văn B");

        // Từ chối không nhập lý do -> bị chặn
        assertThatThrownBy(() -> adminUserService.reviewKyc(
                adminId, userId, new KycDtos.AdminKycReviewRequest(ReviewDecision.REJECTED, ""), "127.0.0.1"))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("REJECTION_REASON_REQUIRED");

        // Từ chối có lý do -> REJECTED
        var rejected = adminUserService.reviewKyc(
                adminId, userId,
                new KycDtos.AdminKycReviewRequest(ReviewDecision.REJECTED, "Ảnh mặt sau CCCD bị lóa sáng"),
                "127.0.0.1");
        assertThat(rejected.kycStatus()).isEqualTo(KycStatus.REJECTED);
        assertThat(rejected.kycNote()).isEqualTo("Ảnh mặt sau CCCD bị lóa sáng");

        // Gửi lại và Admin duyệt -> APPROVED
        userService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Lê Văn B", "092098001234", null, front, putKyc(userId), selfie));
        var approved = adminUserService.reviewKyc(
                adminId, userId,
                new KycDtos.AdminKycReviewRequest(ReviewDecision.APPROVED, "Đối chiếu khớp"),
                "127.0.0.1");
        assertThat(approved.kycStatus()).isEqualTo(KycStatus.APPROVED);
        assertThat(recordedAudits).hasSize(2);

        // Cùng user đã APPROVED gửi lại -> 409 KYC_ALREADY_APPROVED (#18)
        assertThatThrownBy(() -> userService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Lê Văn B", "092098009999", null, front, putKyc(userId), selfie)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("KYC_ALREADY_APPROVED");

        // User khác dùng số CCCD đã thuộc về user này -> 409 DUPLICATE_ID_NUMBER
        UUID otherUserId = UUID.randomUUID();
        userStore.put(otherUserId, new User(otherUserId, Role.FARMER, "Người Khác", "+84903334444", null, NOW));
        assertThatThrownBy(() -> userService.submitKyc(otherUserId, new KycDtos.SubmitKycRequest(
                "Người Khác", "092098001234", null, putKyc(otherUserId), putKyc(otherUserId), putKyc(otherUserId))))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("DUPLICATE_ID_NUMBER");
    }

    @Test
    void updateProfileNormalizesPhoneChecksDuplicatesAndRequiresAtLeastOneContact() {
        UUID userAId = UUID.randomUUID();
        UUID userBId = UUID.randomUUID();
        userStore.put(userAId, new User(userAId, Role.FARMER, null, null, "usera@agridrone.vn", NOW));
        userStore.put(userBId, new User(userBId, Role.FARMER, "Người B", "+84908889999", "userb@agridrone.vn", NOW));

        var updated = userService.updateProfile(userAId, new UserProfileDtos.UpdateProfileRequest(
                "  Lê Nguyễn  ",
                "0901 234 567",
                null,
                "https://cdn.agridrone.vn/avatar.jpg",
                "Cần Thơ",
                "Quận Ninh Kiều, TP. Cần Thơ"));

        assertThat(updated.fullName()).isEqualTo("Lê Nguyễn");
        assertThat(updated.phone()).isEqualTo("+84901234567");
        assertThat(updated.email()).isEqualTo("usera@agridrone.vn");
        assertThat(updated.province()).isEqualTo("Cần Thơ");
        assertThat(updated.addressText()).isEqualTo("Quận Ninh Kiều, TP. Cần Thơ");
        assertThat(updated.avatarUrl()).isEqualTo("https://cdn.agridrone.vn/avatar.jpg");

        // Trùng SĐT của người dùng khác -> 409 DUPLICATE_PHONE
        assertThatThrownBy(() -> userService.updateProfile(userAId, new UserProfileDtos.UpdateProfileRequest(
                "Lê Nguyễn", "0908889999", null, null, "Cần Thơ", null)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("DUPLICATE_PHONE");

        // Xóa trống SĐT khi tài khoản đã có SĐT -> 400 PHONE_REQUIRED (#22)
        assertThatThrownBy(() -> userService.updateProfile(userAId, new UserProfileDtos.UpdateProfileRequest(
                "Lê Nguyễn", "   ", "   ", null, null, null)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("PHONE_REQUIRED");

        // User chỉ có email (chưa có SĐT) xóa trống cả email -> 400 CONTACT_REQUIRED
        UUID emailOnlyUserId = UUID.randomUUID();
        userStore.put(emailOnlyUserId, new User(emailOnlyUserId, Role.FARMER, "Email Only", null, "only@agridrone.vn", NOW));
        assertThatThrownBy(() -> userService.updateProfile(emailOnlyUserId, new UserProfileDtos.UpdateProfileRequest(
                "Email Only", null, "   ", null, null, null)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("CONTACT_REQUIRED");
    }

    @Test
    void kycSubmissionAutoApprovesWhenGeminiFaceMatchReaches85Percent() {
        GeminiKycService mockGemini = mock(GeminiKycService.class);
        when(mockGemini.isConfigured()).thenReturn(true);
        UserService aiUserService = new UserService(
                users, partners, storage, Clock.fixed(NOW, ZoneOffset.UTC), mockGemini, auditLogs);

        UUID userId = UUID.randomUUID();
        User user = new User(userId, Role.FARMER, "Nguyễn Văn A", "+84901234567", "a@test.vn", NOW);
        userStore.put(userId, user);
        String front = putKyc(userId);
        String back = putKyc(userId);
        String selfie1 = putKyc(userId);
        String selfie2 = putKyc(userId);

        when(mockGemini.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(validCccdOcr("092098001111", "NGUYỄN VĂN A", "1995-05-15"));

        // Lần 1: Khớp 80% (< 85%) -> RETRY_REQUIRED (còn 2 lần thử, chưa chuyển duyệt thủ công)
        when(mockGemini.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 80.0, false, "Hơi tối"));
        var retryRes = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn A", "092098001111", null, front, back, selfie1));
        assertThat(retryRes.kycStatus()).isEqualTo(KycStatus.RETRY_REQUIRED);
        assertThat(retryRes.kycFaceAttempts()).isEqualTo(1);
        assertThat(retryRes.kycRemainingFaceAttempts()).isEqualTo(2);
        assertThat(retryRes.kycDateOfBirth()).isEqualTo(LocalDate.of(1995, 5, 15));

        // Lần 2 với ảnh selfie mới: Khớp 91.5% (>= 85%) -> tự động APPROVED + reset số lần thử về 0
        when(mockGemini.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 91.5, false, "Khuôn mặt trùng khớp rõ nét"));
        var approvedRes = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn A", "092098001111", null, front, back, selfie2));
        assertThat(approvedRes.kycStatus()).isEqualTo(KycStatus.APPROVED);
        assertThat(approvedRes.kycFaceAttempts()).isEqualTo(0);
        assertThat(approvedRes.kycRemainingFaceAttempts()).isEqualTo(3);
        assertThat(recordedAudits).anyMatch(a -> a.getAction().equals("KYC_AI_AUTO_APPROVED"));
    }

    @Test
    void faceVerificationRetries3TimesThenEscalatesToAdminAndResetsOnReject() {
        GeminiKycService mockGemini = mock(GeminiKycService.class);
        when(mockGemini.isConfigured()).thenReturn(true);
        UserService aiUserService = new UserService(
                users, partners, storage, Clock.fixed(NOW, ZoneOffset.UTC), mockGemini, auditLogs);

        UUID userId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        userStore.put(userId, new User(userId, Role.FARMER, "Nguyễn Văn Đức", "+84901112233", "duc@test.vn", NOW));
        userStore.put(adminId, new User(adminId, Role.ADMIN, "Admin", "+84909999999", null, NOW));

        String front = putKyc(userId);
        String back = putKyc(userId);
        String selfie1 = putKyc(userId);
        String selfie2 = putKyc(userId);
        String selfie3 = putKyc(userId);

        when(mockGemini.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(validCccdOcr("092098005555", Normalizer.normalize("NGUYỄN VĂN ĐỨC", Normalizer.Form.NFD), "1994-03-10"));
        when(mockGemini.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(false, 52.0, false, "Ảnh ngược sáng"));

        // Lần thất bại 1 -> RETRY_REQUIRED, còn 2 lần
        var r1 = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "nguyễn văn đức", "092098005555", null, front, back, selfie1));
        assertThat(r1.kycStatus()).isEqualTo(KycStatus.RETRY_REQUIRED);
        assertThat(r1.kycFaceAttempts()).isEqualTo(1);
        assertThat(r1.kycRemainingFaceAttempts()).isEqualTo(2);

        // Chống double-submit cùng ảnh selfie1 -> 400 NEW_SELFIE_REQUIRED và KHÔNG tăng bộ đếm
        assertThatThrownBy(() -> aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Đức", "092098005555", null, front, back, selfie1)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("NEW_SELFIE_REQUIRED");
        assertThat(userStore.get(userId).getKycFaceAttempts()).isEqualTo(1);

        // Lần thất bại 2 (ảnh selfie2) -> RETRY_REQUIRED, còn 1 lần
        var r2 = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Đức", "092098005555", null, front, back, selfie2));
        assertThat(r2.kycStatus()).isEqualTo(KycStatus.RETRY_REQUIRED);
        assertThat(r2.kycFaceAttempts()).isEqualTo(2);
        assertThat(r2.kycRemainingFaceAttempts()).isEqualTo(1);

        // Lần thất bại 3 (ảnh selfie3) -> tự động chuyển PENDING (duyệt thủ công) + ghi AuditLog
        var r3 = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Đức", "092098005555", null, front, back, selfie3));
        assertThat(r3.kycStatus()).isEqualTo(KycStatus.PENDING);
        assertThat(r3.kycFaceAttempts()).isEqualTo(3);
        assertThat(r3.kycRemainingFaceAttempts()).isEqualTo(0);
        assertThat(recordedAudits).anyMatch(a -> a.getAction().equals("KYC_ESCALATED_MANUAL_REVIEW"));

        // Đang PENDING không thể gửi đè tiếp -> 409 KYC_PENDING_MANUAL_REVIEW
        assertThatThrownBy(() -> aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Đức", "092098005555", null, front, back, putKyc(userId))))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("KYC_PENDING_MANUAL_REVIEW");

        // Admin từ chối -> reset attempts về 0 để user có 3 lượt mới
        var rejected = adminUserService.reviewKyc(
                adminId, userId, new KycDtos.AdminKycReviewRequest(ReviewDecision.REJECTED, "Chụp lại selfie đủ sáng"), "127.0.0.1");
        assertThat(rejected.kycStatus()).isEqualTo(KycStatus.REJECTED);
        assertThat(rejected.kycFaceAttempts()).isEqualTo(0);
        assertThat(rejected.kycRemainingFaceAttempts()).isEqualTo(3);

        // User nộp lại sau khi bị từ chối và khớp mặt -> APPROVED
        when(mockGemini.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 93.0, false, "Khớp tốt"));
        var approved = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Đức", "092098005555", null, front, back, putKyc(userId)));
        assertThat(approved.kycStatus()).isEqualTo(KycStatus.APPROVED);
        assertThat(approved.kycFaceAttempts()).isEqualTo(0);
    }

    @Test
    void cccdFieldMismatchUnreadableAndTransientErrorsDoNotConsumeFaceAttempts() {
        GeminiKycService mockGemini = mock(GeminiKycService.class);
        when(mockGemini.isConfigured()).thenReturn(true);
        UserService aiUserService = new UserService(
                users, partners, storage, Clock.fixed(NOW, ZoneOffset.UTC), mockGemini, auditLogs);

        UUID userId = UUID.randomUUID();
        userStore.put(userId, new User(userId, Role.FARMER, "Nguyễn Văn A", "+84901234568", "b@test.vn", NOW));
        String front = putKyc(userId);
        String back = putKyc(userId);
        String selfie = putKyc(userId);

        // 1. Sai Họ tên so với CCCD -> 422 KYC_FIELD_MISMATCH, attempts giữ nguyên 0
        when(mockGemini.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(validCccdOcr("092098007777", "NGUYỄN VĂN A", "1990-01-01"));
        assertThatThrownBy(() -> aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Trần Thị Khác", "092098007777", null, front, back, selfie)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    var apiEx = (ApiException) ex;
                    assertThat(apiEx.getCode()).isEqualTo("KYC_FIELD_MISMATCH");
                    assertThat(apiEx.getFieldErrors()).containsKey("fullName");
                });
        assertThat(userStore.get(userId).getKycFaceAttempts()).isEqualTo(0);

        // 2. Ảnh CCCD mờ không đọc được -> 422 KYC_DOCUMENT_UNREADABLE, attempts giữ nguyên 0
        when(mockGemini.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(new KycAiDtos.OcrDocumentResult(
                        false, "Ảnh bị lóa sáng", 30.0, null, null, null, null, null, null, null, null));
        assertThatThrownBy(() -> aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn A", "092098007777", null, front, back, selfie)))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("KYC_DOCUMENT_UNREADABLE");
        assertThat(userStore.get(userId).getKycFaceAttempts()).isEqualTo(0);

        // 3. OCR khớp mềm (mất dấu tiếng Việt) nhưng face compare lỗi 429 -> fallback PENDING duyệt tay (#19), không trừ lượt
        when(mockGemini.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(validCccdOcr("092098007777", "NGUYEN VAN A", "1990-01-01"));
        when(mockGemini.compareFaces(any(), any(), any(), any()))
                .thenThrow(new ApiException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                        "AI_RATE_LIMITED", "Hệ thống đang quá tải"));
        var fallback = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn A", "092098007777", null, front, back, selfie));
        assertThat(fallback.kycStatus()).isEqualTo(KycStatus.PENDING);
        assertThat(userStore.get(userId).getKycFaceAttempts()).isEqualTo(0);

        // 4. Scale 0–1 (0.87) được tự động chuẩn hóa thành 87.0 (>= 85.0) và tự duyệt APPROVED
        UUID zeroOneUserId = UUID.randomUUID();
        userStore.put(zeroOneUserId, new User(zeroOneUserId, Role.FARMER, "Nguyễn Văn C", "+84901234569", "c@test.vn", NOW));
        when(mockGemini.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(validCccdOcr("092098008888", "NGUYỄN VĂN C", "1992-02-02"));
        org.mockito.Mockito.doReturn(new KycAiDtos.FaceCompareResult(true, 0.87, false, "Cùng một người"))
                .when(mockGemini).compareFaces(any(), any(), any(), any());
        var zeroOneRes = aiUserService.submitKyc(zeroOneUserId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn C", "092098008888", null, putKyc(zeroOneUserId), putKyc(zeroOneUserId), putKyc(zeroOneUserId)));
        assertThat(zeroOneRes.kycStatus()).isEqualTo(KycStatus.APPROVED);
    }

    @Test
    void submitKycUsesInjectedFaceVerificationServiceIndependentlyFromGeminiOcr() {
        GeminiKycService mockGeminiOcr = mock(GeminiKycService.class);
        FaceVerificationService mockOnnx = mock(FaceVerificationService.class);
        when(mockGeminiOcr.isConfigured()).thenReturn(true);
        when(mockOnnx.isConfigured()).thenReturn(true);
        UserService hybridService = new UserService(
                users, partners, storage, Clock.fixed(NOW, ZoneOffset.UTC), mockGeminiOcr, mockOnnx, auditLogs);

        UUID userId = UUID.randomUUID();
        userStore.put(userId, new User(userId, Role.FARMER, "Trần Minh", "+84902223344", "minh@test.vn", NOW));
        when(mockGeminiOcr.extractDocumentFromStorage(any(), any(), any()))
                .thenReturn(validCccdOcr("092099004444", "TRẦN MINH", "1996-06-20"));
        when(mockOnnx.compareFaces(any(), any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 89.2, false, "Khuôn mặt trùng khớp với ảnh CCCD (điểm sinh trắc học 89.2%)."));

        var res = hybridService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Trần Minh", "092099004444", null, putKyc(userId), putKyc(userId), putKyc(userId)));
        assertThat(res.kycStatus()).isEqualTo(KycStatus.APPROVED);
        verify(mockOnnx).compareFaces(any(), any(), any(), any());
        verify(mockGeminiOcr, never()).compareFaces(any(), any(), any(), any());
    }

    @Test
    void fixedSignupRoleAndPerRoleCccdDuplicateCheckAllowsCrossRoleButBlocksSameRole() {
        // 1. Đăng ký tài khoản Phi công (PARTNER) từ signup_role trong JWT metadata
        UUID pilotId = UUID.randomUUID();
        Jwt pilotJwt = Jwt.withTokenValue("tok-pilot")
                .header("alg", "ES256")
                .subject(pilotId.toString())
                .claim("email", "pilot1@agridrone.vn")
                .claim("user_metadata", Map.of("signup_role", "PARTNER"))
                .build();
        User pilot = provisioning.resolveOrProvision(pilotId, pilotJwt);
        assertThat(pilot.getRole()).isEqualTo(Role.PARTNER);

        // 2. Đăng ký tài khoản Khách hàng (FARMER) dùng chung số CCCD
        UUID farmer1Id = UUID.randomUUID();
        Jwt farmer1Jwt = Jwt.withTokenValue("tok-f1")
                .header("alg", "ES256")
                .subject(farmer1Id.toString())
                .claim("email", "farmer1@agridrone.vn")
                .claim("user_metadata", Map.of("signup_role", "FARMER"))
                .build();
        User farmer1 = provisioning.resolveOrProvision(farmer1Id, farmer1Jwt);
        assertThat(farmer1.getRole()).isEqualTo(Role.FARMER);

        String sharedCccd = "079098001234";
        userService.submitKyc(farmer1Id, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Hùng", sharedCccd, "0905556666", putKyc(farmer1Id), putKyc(farmer1Id), putKyc(farmer1Id)));

        // Bước 3-4: Tài khoản Phi công kiểm tra trùng với cùng CCCD -> KHÔNG trùng vì khác vai trò
        assertThat(userService.checkDuplicateCccdForSameRole(pilotId, Role.PARTNER, sharedCccd)).isEmpty();
        var pilotSubmitted = userService.submitKyc(pilotId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Hùng", sharedCccd, "0905556666", putKyc(pilotId), putKyc(pilotId), putKyc(pilotId)));
        assertThat(pilotSubmitted.kycIdNumber()).isEqualTo(sharedCccd);
        // Hai tài khoản khác vai trò của cùng một người được dùng chung số điện thoại
        assertThat(pilotSubmitted.phone()).isEqualTo("+84905556666");
        assertThat(farmer1.getPhone()).isEqualTo("+84905556666");

        // Bước 3-4 & 7: Tài khoản Khách hàng thứ 2 dùng lại CCCD -> BỊ CHẶN cùng vai trò kèm fieldErrors.idNumber
        UUID farmer2Id = UUID.randomUUID();
        User farmer2 = new User(farmer2Id, Role.FARMER, "Khách 2", null, "farmer2@agridrone.vn", NOW);
        userStore.put(farmer2Id, farmer2);

        assertThat(userService.checkDuplicateCccdForSameRole(farmer2Id, Role.FARMER, sharedCccd))
                .contains("CCCD này đã có tài khoản khách hàng. Hãy đăng nhập tài khoản đó.");

        // Khách hàng thứ 2 dùng CCCD khác nhưng thiếu hoặc trùng số điện thoại cùng vai trò -> BỊ CHẶN
        assertThatThrownBy(() -> userService.submitKyc(farmer2Id, new KycDtos.SubmitKycRequest(
                "Khách Hai", "079098009999", null, putKyc(farmer2Id), putKyc(farmer2Id), putKyc(farmer2Id))))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("PHONE_REQUIRED");
        assertThatThrownBy(() -> userService.submitKyc(farmer2Id, new KycDtos.SubmitKycRequest(
                "Khách Hai", "079098009999", "+84905556666",
                putKyc(farmer2Id), putKyc(farmer2Id), putKyc(farmer2Id))))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    assertThat(((ApiException) ex).getCode()).isEqualTo("DUPLICATE_PHONE");
                    assertThat(((ApiException) ex).getFieldErrors()).containsKey("phone");
                });

        assertThatThrownBy(() -> userService.submitKyc(farmer2Id, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn Hùng", sharedCccd, null, putKyc(farmer2Id), putKyc(farmer2Id), putKyc(farmer2Id))))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException apiEx = (ApiException) ex;
                    assertThat(apiEx.getCode()).isEqualTo("DUPLICATE_ID_NUMBER");
                    assertThat(apiEx.getFieldErrors()).containsEntry(
                            "idNumber",
                            "CCCD này đã có tài khoản khách hàng. Hãy đăng nhập tài khoản đó.");
                });
    }

    private static KycAiDtos.OcrDocumentResult validCccdOcr(String idNo, String fullName, String dob) {
        return new KycAiDtos.OcrDocumentResult(
                true, null, 96.0, idNo, fullName, dob, null, "2035-01-01", null, null, null);
    }

    private String putKyc(UUID ownerId) {
        String key = StorageKeys.kycKey(ownerId, "image/jpeg");
        storage.put(ObjectStorage.Visibility.PRIVATE, key, new byte[]{1, 2, 3}, "image/jpeg");
        return key;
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