package com.droneapp.flow;

import com.droneapp.module.admin.controller.AdminPartnerController;
import com.droneapp.module.admin.controller.AdminUserController;
import com.droneapp.module.admin.service.AdminPartnerService;
import com.droneapp.module.admin.service.AdminUserService;
import com.droneapp.module.iam.controller.UserController;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.RegistrationFaceCheckRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.JwtUserProvisioningService;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.module.partner.controller.PartnerController;
import com.droneapp.module.partner.controller.PartnerRegistrationController;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.repository.DroneRepository;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;
import com.droneapp.module.partner.repository.PartnerProfileRepository;
import com.droneapp.module.partner.service.PartnerService;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.config.BootstrapAdminProperties;
import com.droneapp.shared.config.CorsProperties;
import com.droneapp.shared.config.DeviceJwtConverter;
import com.droneapp.shared.config.SecurityConfig;
import com.droneapp.shared.config.SecurityErrorHandler;
import com.droneapp.shared.config.SupabaseProperties;
import com.droneapp.shared.controller.PingController;
import com.droneapp.shared.exception.ApiExceptionHandler;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.UploadController;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Shared full-HTTP-stack MockMvc test harness using real Spring SecurityFilterChain, real DeviceJwtConverter,
 * real Controllers & Services, real ApiExceptionHandler/SecurityErrorHandler, and stateful in-memory stores.
 */
@WebMvcTest(controllers = {
        PingController.class,
        UserController.class,
        UploadController.class,
        PartnerRegistrationController.class,
        PartnerController.class,
        AdminUserController.class,
        AdminPartnerController.class
})
@Import({
        SecurityConfig.class,
        DeviceJwtConverter.class,
        SecurityErrorHandler.class,
        ApiExceptionHandler.class,
        JwtUserProvisioningService.class,
        UserService.class,
        AdminUserService.class,
        PartnerService.class,
        AdminPartnerService.class,
        FlowTestSupport.TestHarnessConfig.class
})
@SuppressWarnings("null")
abstract class FlowTestSupport {
    static final Instant NOW = Instant.parse("2026-12-26T05:00:00Z");
    static final String TEST_JWT_SECRET = "agridrone-flow-test-hs256-secret-key-minimum-32-bytes";
    static final String BOOTSTRAP_ADMIN_PHONE = "+84999999999";
    static final byte[] SAMPLE_JPEG = {
            (byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F', 0, 1
    };
    static final String SAMPLE_JPEG_BASE64 = Base64.getEncoder().encodeToString(SAMPLE_JPEG);

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected InMemoryStore store;

    @BeforeEach
    void resetStore() {
        store.clear();
    }

    protected String bearerFor(UUID userId, String email, String phone) throws Exception {
        return bearerFor(userId, email, phone, null);
    }

    protected String bearerFor(UUID userId, String email, String phone, Map<String, Object> userMetadata)
            throws Exception {
        var claimsBuilder = new JWTClaimsSet.Builder()
                .subject(userId.toString())
                .issueTime(Date.from(NOW.minusSeconds(60)))
                .expirationTime(Date.from(NOW.plusSeconds(3600)));
        if (email != null) claimsBuilder.claim("email", email);
        if (phone != null) claimsBuilder.claim("phone", phone);
        if (userMetadata != null) claimsBuilder.claim("user_metadata", userMetadata);

        var signed = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claimsBuilder.build());
        signed.sign(new MACSigner(TEST_JWT_SECRET.getBytes(StandardCharsets.UTF_8)));
        return "Bearer " + signed.serialize();
    }

    protected String adminBearer(UUID adminId) throws Exception {
        return bearerFor(adminId, "admin@agridrone.vn", BOOTSTRAP_ADMIN_PHONE,
                Map.of("full_name", "Quản trị viên AgriDrone"));
    }

    static final class InMemoryStore {
        final Map<UUID, User> users = new HashMap<>();
        final Map<UUID, PartnerProfile> partners = new HashMap<>();
        final Map<UUID, PartnerDocument> documents = new HashMap<>();
        final Map<UUID, Drone> drones = new HashMap<>();
        final List<AuditLog> auditLogs = new ArrayList<>();
        final List<Notification> notifications = new ArrayList<>();
        final Map<String, ObjectStorage.StoredObject> storageObjects = new HashMap<>();

        void clear() {
            users.clear();
            partners.clear();
            documents.clear();
            drones.clear();
            auditLogs.clear();
            notifications.clear();
            storageObjects.clear();
        }
    }

    @TestConfiguration
    static class TestHarnessConfig {
        @Bean
        InMemoryStore inMemoryStore() {
            return new InMemoryStore();
        }

        @Bean
        @Primary
        Clock testClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }

        @Bean
        SupabaseProperties supabaseProperties() {
            return new SupabaseProperties("", "", "", TEST_JWT_SECRET);
        }

        @Bean
        AuthProperties authProperties() {
            return new AuthProperties(0);
        }

        @Bean
        BootstrapAdminProperties bootstrapAdminProperties() {
            return new BootstrapAdminProperties(BOOTSTRAP_ADMIN_PHONE, "AgriDrone Admin");
        }

        @Bean
        CorsProperties corsProperties() {
            return new CorsProperties(List.of("http://localhost:*"));
        }

        @Bean
        GeminiKycService geminiKycService() {
            var gemini = mock(GeminiKycService.class);
            when(gemini.isConfigured()).thenReturn(false);
            return gemini;
        }

        @Bean
        ObjectStorage objectStorage(InMemoryStore store) {
            return new ObjectStorage() {
                @Override
                public void put(Visibility visibility, String key, byte[] bytes, String contentType) {
                    store.storageObjects.put(visibility + ":" + key, new StoredObject(bytes, contentType));
                }

                @Override
                public Optional<StoredObject> get(Visibility visibility, String key) {
                    return Optional.ofNullable(store.storageObjects.get(visibility + ":" + key));
                }

                @Override
                public boolean exists(Visibility visibility, String key) {
                    return store.storageObjects.containsKey(visibility + ":" + key);
                }

                @Override
                public void delete(Visibility visibility, String key) {
                    store.storageObjects.remove(visibility + ":" + key);
                }

                @Override
                public String publicUrl(String key) {
                    return "https://test.supabase.co/storage/v1/object/public/agridrone-public/" + key;
                }

                @Override
                public String createSignedUrl(Visibility visibility, String key, int expiresInSeconds) {
                    if (!exists(visibility, key)) {
                        throw new com.droneapp.shared.exception.ApiException(
                                org.springframework.http.HttpStatus.NOT_FOUND, "FILE_NOT_FOUND", "Not found");
                    }
                    return "https://test.supabase.co/storage/v1/object/sign/agridrone-kyc/" + key + "?token=test-sig";
                }
            };
        }

        @Bean
        UserRepository userRepository(InMemoryStore store) {
            var repo = mock(UserRepository.class);
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.users.get(inv.<UUID>getArgument(0))));
            when(repo.lockById(any())).thenAnswer(inv -> Optional.ofNullable(store.users.get(inv.<UUID>getArgument(0))));
            when(repo.save(any())).thenAnswer(inv -> {
                User u = inv.getArgument(0);
                store.users.put(u.getId(), u);
                return u;
            });
            when(repo.saveAndFlush(any())).thenAnswer(inv -> {
                User u = inv.getArgument(0);
                store.users.put(u.getId(), u);
                return u;
            });
            when(repo.insertIfAbsent(any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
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
                        if (store.users.containsKey(id)) {
                            return 0;
                        }
                        boolean dupEmail = email != null && store.users.values().stream()
                                .anyMatch(u -> u.getDeletedAt() == null && email.equalsIgnoreCase(u.getEmail()));
                        boolean dupPhone = phone != null && store.users.values().stream()
                                .anyMatch(u -> u.getDeletedAt() == null
                                        && phone.equals(u.getPhone()) && u.getRole() == role);
                        if (dupEmail || dupPhone) {
                            return 0;
                        }
                        User created = new User(id, role, fullName, phone, email, now);
                        created.recordLogin(now);
                        if (kycStatus == KycStatus.APPROVED) {
                            created.approveKyc(created, kycNote, kycReviewedAt != null ? kycReviewedAt : now);
                        }
                        store.users.put(id, created);
                        return 1;
                    });
            when(repo.existsByPhoneAndRoleAndDeletedAtIsNull(any(), any())).thenAnswer(inv ->
                    store.users.values().stream().anyMatch(u -> u.getDeletedAt() == null
                            && inv.getArgument(0).equals(u.getPhone()) && u.getRole() == inv.getArgument(1)));
            when(repo.existsByPhoneAndRoleAndIdNotAndDeletedAtIsNull(any(), any(), any())).thenAnswer(inv ->
                    store.users.values().stream().anyMatch(u -> u.getDeletedAt() == null
                            && inv.getArgument(0).equals(u.getPhone()) && u.getRole() == inv.getArgument(1)
                            && !u.getId().equals(inv.getArgument(2))));
            when(repo.findByEmailIgnoreCaseAndDeletedAtIsNull(anyString())).thenAnswer(inv -> {
                String e = inv.getArgument(0);
                return store.users.values().stream()
                        .filter(u -> u.getDeletedAt() == null && u.getEmail() != null && e.equalsIgnoreCase(u.getEmail()))
                        .findFirst();
            });
            when(repo.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusNot(anyString(), any(), any()))
                    .thenAnswer(inv -> {
                        String idNo = inv.getArgument(0);
                        UUID excludedId = inv.getArgument(1);
                        KycStatus excludedStatus = inv.getArgument(2);
                        return store.users.values().stream().anyMatch(u ->
                                u.getDeletedAt() == null
                                        && !u.getId().equals(excludedId)
                                        && u.getKycStatus() != excludedStatus
                                        && u.getKycIdNumber() != null
                                        && u.getKycIdNumber().equalsIgnoreCase(idNo));
                    });
            when(repo.existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusIn(anyString(), any(), any()))
                    .thenAnswer(inv -> {
                        String idNo = inv.getArgument(0);
                        UUID excludedId = inv.getArgument(1);
                        Collection<KycStatus> statuses = inv.getArgument(2);
                        return store.users.values().stream().anyMatch(u ->
                                u.getDeletedAt() == null
                                        && !u.getId().equals(excludedId)
                                        && statuses.contains(u.getKycStatus())
                                        && u.getKycIdNumber() != null
                                        && u.getKycIdNumber().equalsIgnoreCase(idNo));
                    });
            when(repo.existsByKycIdNumberIgnoreCaseAndRoleAndIdNotAndDeletedAtIsNullAndKycStatusIn(
                    anyString(), any(), any(), any()))
                    .thenAnswer(inv -> {
                        String idNo = inv.getArgument(0);
                        Role role = inv.getArgument(1);
                        UUID excludedId = inv.getArgument(2);
                        Collection<KycStatus> statuses = inv.getArgument(3);
                        return store.users.values().stream().anyMatch(u ->
                                u.getDeletedAt() == null
                                        && u.getRole() == role
                                        && !u.getId().equals(excludedId)
                                        && statuses.contains(u.getKycStatus())
                                        && u.getKycIdNumber() != null
                                        && u.getKycIdNumber().equalsIgnoreCase(idNo));
                    });
            when(repo.findAllByOrderByCreatedAtDescIdAsc(any(Pageable.class))).thenAnswer(inv -> {
                Pageable p = inv.getArgument(0);
                List<User> list = new ArrayList<>(store.users.values());
                list.sort(Comparator.comparing(User::getCreatedAt).reversed());
                return new PageImpl<>(list, p, list.size());
            });
            when(repo.findByKycStatusAndDeletedAtIsNullOrderByUpdatedAtDesc(any(KycStatus.class), any(Pageable.class)))
                    .thenAnswer(inv -> {
                        KycStatus st = inv.getArgument(0);
                        Pageable p = inv.getArgument(1);
                        List<User> list = store.users.values().stream()
                                .filter(u -> u.getDeletedAt() == null && u.getKycStatus() == st)
                                .toList();
                        return new PageImpl<>(list, p, list.size());
                    });
            return repo;
        }

        @Bean
        RegistrationFaceCheckRepository registrationFaceCheckRepository() {
            return mock(RegistrationFaceCheckRepository.class);
        }

        @Bean
        PartnerProfileRepository partnerProfileRepository(InMemoryStore store) {
            var repo = mock(PartnerProfileRepository.class);
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.partners.get(inv.<UUID>getArgument(0))));
            when(repo.lockById(any())).thenAnswer(inv -> Optional.ofNullable(store.partners.get(inv.<UUID>getArgument(0))));
            when(repo.save(any())).thenAnswer(inv -> {
                PartnerProfile p = inv.getArgument(0);
                store.partners.put(p.getUserId(), p);
                return p;
            });
            when(repo.findByDeletedAtIsNullOrderByCreatedAtDesc(any(Pageable.class))).thenAnswer(inv -> {
                Pageable p = inv.getArgument(0);
                List<PartnerProfile> list = store.partners.values().stream()
                        .filter(x -> x.getDeletedAt() == null).toList();
                return new PageImpl<>(list, p, list.size());
            });
            when(repo.findByVerificationStatusAndDeletedAtIsNullOrderByCreatedAtDesc(any(VerificationStatus.class), any(Pageable.class)))
                    .thenAnswer(inv -> {
                        VerificationStatus st = inv.getArgument(0);
                        Pageable p = inv.getArgument(1);
                        List<PartnerProfile> list = store.partners.values().stream()
                                .filter(x -> x.getDeletedAt() == null && x.getVerificationStatus() == st).toList();
                        return new PageImpl<>(list, p, list.size());
                    });
            return repo;
        }

        @Bean
        PartnerDocumentRepository partnerDocumentRepository(InMemoryStore store) {
            var repo = mock(PartnerDocumentRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                PartnerDocument d = inv.getArgument(0);
                store.documents.put(d.getId(), d);
                return d;
            });
            when(repo.findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(any(), any()))
                    .thenAnswer(inv -> {
                        UUID uid = inv.getArgument(0);
                        PartnerDocumentType type = inv.getArgument(1);
                        return store.documents.values().stream()
                                .filter(d -> d.getDeletedAt() == null
                                        && d.getPartner().getUserId().equals(uid)
                                        && d.getDocumentType() == type)
                                .max(Comparator.comparing(PartnerDocument::getCreatedAt));
                    });
            when(repo.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtAsc(any())).thenAnswer(inv -> {
                UUID uid = inv.getArgument(0);
                return store.documents.values().stream()
                        .filter(d -> d.getDeletedAt() == null && d.getPartner().getUserId().equals(uid))
                        .sorted(Comparator.comparing(PartnerDocument::getCreatedAt))
                        .toList();
            });
            return repo;
        }

        @Bean
        DroneRepository droneRepository(InMemoryStore store) {
            var repo = mock(DroneRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                Drone d = inv.getArgument(0);
                store.drones.put(d.getId(), d);
                return d;
            });
            when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.drones.get(inv.<UUID>getArgument(0))));
            when(repo.lockById(any())).thenAnswer(inv -> Optional.ofNullable(store.drones.get(inv.<UUID>getArgument(0))));
            when(repo.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(any())).thenAnswer(inv -> {
                UUID uid = inv.getArgument(0);
                return store.drones.values().stream()
                        .filter(d -> d.getDeletedAt() == null && d.getPartner().getUserId().equals(uid))
                        .sorted(Comparator.comparing(Drone::getCreatedAt).reversed())
                        .toList();
            });
            when(repo.findByIdAndPartnerUserIdAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> {
                UUID droneId = inv.getArgument(0);
                UUID uid = inv.getArgument(1);
                Drone d = store.drones.get(droneId);
                if (d != null && d.getDeletedAt() == null && d.getPartner().getUserId().equals(uid)) {
                    return Optional.of(d);
                }
                return Optional.empty();
            });
            when(repo.existsBySerialNumberIgnoreCaseAndDeletedAtIsNull(anyString())).thenAnswer(inv -> {
                String serial = inv.getArgument(0);
                return store.drones.values().stream()
                        .anyMatch(d -> d.getDeletedAt() == null && serial.equalsIgnoreCase(d.getSerialNumber()));
            });
            when(repo.existsBySerialNumberIgnoreCaseAndIdNotAndDeletedAtIsNull(anyString(), any())).thenAnswer(inv -> {
                String serial = inv.getArgument(0);
                UUID excludeId = inv.getArgument(1);
                return store.drones.values().stream()
                        .anyMatch(d -> d.getDeletedAt() == null && !d.getId().equals(excludeId)
                                && serial.equalsIgnoreCase(d.getSerialNumber()));
            });
            return repo;
        }

        @Bean
        AuditLogRepository auditLogRepository(InMemoryStore store) {
            var repo = mock(AuditLogRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                AuditLog log = inv.getArgument(0);
                store.auditLogs.add(log);
                return log;
            });
            return repo;
        }

        @Bean
        NotificationRepository notificationRepository(InMemoryStore store) {
            var repo = mock(NotificationRepository.class);
            when(repo.save(any())).thenAnswer(inv -> {
                Notification n = inv.getArgument(0);
                store.notifications.add(n);
                return n;
            });
            return repo;
        }
    }
}
