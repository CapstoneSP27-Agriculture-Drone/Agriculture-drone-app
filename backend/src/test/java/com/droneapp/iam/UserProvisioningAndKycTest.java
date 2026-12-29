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

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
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
                                .anyMatch(u -> phone.equals(u.getPhone()));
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
        when(users.findByPhoneAndDeletedAtIsNull(any())).thenAnswer(inv -> {
            String phone = inv.getArgument(0);
            synchronized (userStore) {
                return userStore.values().stream()
                        .filter(u -> phone != null && phone.equals(u.getPhone()))
                        .findFirst();
            }
        });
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
                "Lê Văn B", "092098001234", front, back, selfie));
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
                "Lê Văn B", "092098001234", front, putKyc(userId), selfie));
        var approved = adminUserService.reviewKyc(
                adminId, userId,
                new KycDtos.AdminKycReviewRequest(ReviewDecision.APPROVED, "Đối chiếu khớp"),
                "127.0.0.1");
        assertThat(approved.kycStatus()).isEqualTo(KycStatus.APPROVED);
        assertThat(recordedAudits).hasSize(2);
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

        // Xóa cả SĐT lẫn Email -> 400 CONTACT_REQUIRED
        assertThatThrownBy(() -> userService.updateProfile(userAId, new UserProfileDtos.UpdateProfileRequest(
                "Lê Nguyễn", "   ", "   ", null, null, null)))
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
        String selfie = putKyc(userId);

        // Trường hợp 1: Khớp 80% (< 85%) -> giữ PENDING chờ Admin duyệt
        when(mockGemini.compareFacesFromStorage(any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 80.0, false, "Hơi tối"));
        var pendingRes = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn A", "092098001111", front, back, selfie));
        assertThat(pendingRes.kycStatus()).isEqualTo(KycStatus.PENDING);

        // Trường hợp 2: Khớp 91.5% (>= 85%) và không gian lận -> tự động APPROVED + ghi AuditLog
        when(mockGemini.compareFacesFromStorage(any(), any(), any()))
                .thenReturn(new KycAiDtos.FaceCompareResult(true, 91.5, false, "Khuôn mặt trùng khớp rõ nét"));
        var approvedRes = aiUserService.submitKyc(userId, new KycDtos.SubmitKycRequest(
                "Nguyễn Văn A", "092098001111", front, back, selfie));
        assertThat(approvedRes.kycStatus()).isEqualTo(KycStatus.APPROVED);
        assertThat(recordedAudits).anyMatch(a -> a.getAction().equals("KYC_AI_AUTO_APPROVED"));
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
