package com.droneapp.farm;

import com.droneapp.module.admin.service.AdminGardenService;
import com.droneapp.module.farm.dto.GardenDtos;
import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.GardenPhoto;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.repository.FarmRepository;
import com.droneapp.module.farm.repository.FieldRepository;
import com.droneapp.module.farm.repository.GardenPhotoRepository;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.farm.service.GardenService;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.SystemSettingRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class GardenVerificationFlowTest {
    private static final Instant NOW = Instant.parse("2026-12-27T08:00:00Z");
    private static final String SAMPLE_GARDEN_POLYGON = """
            {"type":"Polygon","coordinates":[[
              [105.740000, 10.040000],
              [105.742000, 10.040000],
              [105.742000, 10.042000],
              [105.740000, 10.042000],
              [105.740000, 10.040000]
            ]]}
            """;
    private static final String UPDATED_GARDEN_POLYGON = """
            {"type":"Polygon","coordinates":[[
              [105.740000, 10.040000],
              [105.742500, 10.040000],
              [105.742500, 10.042500],
              [105.740000, 10.042500],
              [105.740000, 10.040000]
            ]]}
            """;
    private static final String OVERLAPPING_NFZ_POLYGON = """
            {"type":"Polygon","coordinates":[[
              [105.741000, 10.041000],
              [105.744000, 10.041000],
              [105.744000, 10.044000],
              [105.741000, 10.044000],
              [105.741000, 10.041000]
            ]]}
            """;

    private Map<UUID, User> userStore;
    private Map<UUID, Farm> farmStore;
    private Map<UUID, Field> fieldStore;
    private Map<UUID, GardenPhoto> photoStore;
    private Map<UUID, NoFlyZone> nfzStore;
    private List<AuditLog> audits;
    private List<Notification> notifications;
    private ObjectStorage storage;

    private User farmer;
    private User otherFarmer;
    private User admin;

    private GardenService gardenService;
    private AdminGardenService adminGardenService;

    @BeforeEach
    void setUp() {
        userStore = new LinkedHashMap<>();
        farmStore = new LinkedHashMap<>();
        fieldStore = new LinkedHashMap<>();
        photoStore = new LinkedHashMap<>();
        nfzStore = new LinkedHashMap<>();
        audits = new ArrayList<>();
        notifications = new ArrayList<>();

        admin = new User(UUID.randomUUID(), Role.ADMIN, "Quản lý", "+84912345678", "admin@agridrone.vn", NOW);
        farmer = new User(UUID.randomUUID(), Role.FARMER, "Nguyễn Văn A", "+84901112233", "farmer@agridrone.vn", NOW);
        farmer.approveKyc(admin, "OK", NOW);
        otherFarmer = new User(UUID.randomUUID(), Role.FARMER, "Trần Văn B", "+84909998877", "other@agridrone.vn", NOW);
        otherFarmer.approveKyc(admin, "OK", NOW);

        userStore.put(admin.getId(), admin);
        userStore.put(farmer.getId(), farmer);
        userStore.put(otherFarmer.getId(), otherFarmer);

        UserRepository userRepo = mock(UserRepository.class);
        when(userRepo.findById(any())).thenAnswer(inv -> Optional.ofNullable(userStore.get(inv.getArgument(0))));

        FarmRepository farmRepo = mock(FarmRepository.class);
        when(farmRepo.save(any())).thenAnswer(inv -> {
            Farm f = inv.getArgument(0);
            farmStore.put(f.getId(), f);
            return f;
        });
        when(farmRepo.findFirstByFarmerIdAndDeletedAtIsNullOrderByCreatedAtAsc(any())).thenAnswer(inv -> {
            UUID uid = inv.getArgument(0);
            return farmStore.values().stream()
                    .filter(f -> f.getFarmer().getId().equals(uid) && f.getDeletedAt() == null)
                    .findFirst();
        });

        FieldRepository fieldRepo = mock(FieldRepository.class);
        when(fieldRepo.save(any())).thenAnswer(inv -> {
            Field f = inv.getArgument(0);
            fieldStore.put(f.getId(), f);
            return f;
        });
        when(fieldRepo.findById(any())).thenAnswer(inv -> Optional.ofNullable(fieldStore.get(inv.getArgument(0))));
        when(fieldRepo.lockById(any())).thenAnswer(inv -> Optional.ofNullable(fieldStore.get(inv.getArgument(0)))
                .filter(f -> f.getDeletedAt() == null));
        when(fieldRepo.findAllByFarmerId(any())).thenAnswer(inv -> {
            UUID uid = inv.getArgument(0);
            return fieldStore.values().stream()
                    .filter(f -> f.getFarm().getFarmer().getId().equals(uid) && f.getDeletedAt() == null)
                    .toList();
        });

        GardenPhotoRepository photoRepo = mock(GardenPhotoRepository.class);
        when(photoRepo.save(any())).thenAnswer(inv -> {
            GardenPhoto p = inv.getArgument(0);
            photoStore.put(p.getId(), p);
            return p;
        });
        when(photoRepo.saveAll(any())).thenAnswer(inv -> {
            Iterable<GardenPhoto> iterable = inv.getArgument(0);
            List<GardenPhoto> saved = new ArrayList<>();
            for (GardenPhoto p : iterable) {
                photoStore.put(p.getId(), p);
                saved.add(p);
            }
            return saved;
        });
        when(photoRepo.findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(any())).thenAnswer(inv -> {
            UUID fid = inv.getArgument(0);
            return photoStore.values().stream()
                    .filter(p -> p.getField().getId().equals(fid) && p.getDeletedAt() == null)
                    .toList();
        });

        NoFlyZoneRepository nfzRepo = mock(NoFlyZoneRepository.class);
        when(nfzRepo.save(any())).thenAnswer(inv -> {
            NoFlyZone z = inv.getArgument(0);
            nfzStore.put(z.getId(), z);
            return z;
        });
        when(nfzRepo.findByActiveTrueAndDeletedAtIsNull()).thenAnswer(inv ->
                nfzStore.values().stream().filter(z -> z.isActive() && z.getDeletedAt() == null).toList());
        when(nfzRepo.findByDeletedAtIsNullOrderByCreatedAtDesc()).thenAnswer(inv ->
                nfzStore.values().stream().filter(z -> z.getDeletedAt() == null).toList());
        when(nfzRepo.findByIdAndDeletedAtIsNull(any())).thenAnswer(inv ->
                Optional.ofNullable(nfzStore.get(inv.getArgument(0))).filter(z -> z.getDeletedAt() == null));

        AuditLogRepository auditRepo = mock(AuditLogRepository.class);
        when(auditRepo.save(any())).thenAnswer(inv -> {
            AuditLog log = inv.getArgument(0);
            audits.add(log);
            return log;
        });

        NotificationRepository notifRepo = mock(NotificationRepository.class);
        when(notifRepo.save(any())).thenAnswer(inv -> {
            Notification n = inv.getArgument(0);
            notifications.add(n);
            return n;
        });

        storage = mock(ObjectStorage.class);
        when(storage.exists(any(), any())).thenReturn(true);

        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        ObjectMapper mapper = new ObjectMapper();
        gardenService = new GardenService(
                userRepo, farmRepo, fieldRepo, photoRepo, nfzRepo, auditRepo, notifRepo, storage, mapper, clock);
        adminGardenService = new AdminGardenService(
                userRepo, fieldRepo, nfzRepo, auditRepo, notifRepo, gardenService,
                new PlatformConfigService(
                        mock(SystemSettingRepository.class)), mapper, clock);
    }

    @Test
    void happyPathMeasuresAreaFlagsMismatchVerifiesInsidePhotosAndApprovesGarden() {
        Actor farmerActor = new Actor(farmer.getId(), Role.FARMER);
        Actor adminActor = new Actor(admin.getId(), Role.ADMIN);

        // Đa giác ~4.8 ha, khai báo 2.0 ha -> lệch > 20% phải gắn cờ areaMismatchFlagged = true
        var draft = gardenService.createGardenDraft(farmerActor, new GardenDtos.SaveGardenRequest(
                "Ruộng Gò Cao", CropGroup.RICE, "Lúa ST25", new BigDecimal("2.00"),
                false, null, null, "Cần Thơ", "Ấp 2, Thới Lai", "Có mương nước", SAMPLE_GARDEN_POLYGON));
        assertThat(draft.status()).isEqualTo(GardenReviewStatus.DRAFT);
        assertThat(draft.measuredAreaHa().doubleValue()).isGreaterThan(4.0);
        assertThat(draft.areaMismatchFlagged()).isTrue();

        // Thêm 2 ảnh chụp bên trong đa giác
        String key1 = StorageKeys.kycKey(farmer.getId(), "image/jpeg");
        String key2 = StorageKeys.kycKey(farmer.getId(), "image/jpeg");
        var p1 = gardenService.addGardenPhoto(farmerActor, draft.id(),
                new GardenDtos.AddGardenPhotoRequest(key1, 10.0410, 105.7410, NOW));
        var p2 = gardenService.addGardenPhoto(farmerActor, draft.id(),
                new GardenDtos.AddGardenPhotoRequest(key2, 10.0412, 105.7412, NOW));
        assertThat(p1.insidePolygon()).isTrue();
        assertThat(p2.insidePolygon()).isTrue();

        // Gửi duyệt -> PENDING_REVIEW
        var submitted = gardenService.submitGardenForReview(farmerActor, draft.id());
        assertThat(submitted.status()).isEqualTo(GardenReviewStatus.PENDING_REVIEW);

        // Admin duyệt + xác nhận địa hình khó -> APPROVED + AuditLog + Notification
        var approved = adminGardenService.reviewGarden(adminActor, draft.id(),
                new GardenDtos.ReviewGardenRequest(ReviewDecision.APPROVED, "Ảnh khớp vệ tinh", true),
                "127.0.0.1");
        assertThat(approved.status()).isEqualTo(GardenReviewStatus.APPROVED);
        assertThat(approved.difficultTerrain()).isTrue();
        assertThat(audits).anyMatch(a -> a.getAction().equals("GARDEN_APPROVED"));
        assertThat(notifications).anyMatch(n -> n.getType().equals("GARDEN_TERRAIN_SET_HARD")
                && n.getBody().contains("khó, phí bay cộng thêm 10%"));

        // Quy tắc E4: Sửa ranh của vườn đã duyệt -> quay về PENDING_REVIEW
        var editedBoundary = gardenService.updateGarden(farmerActor, draft.id(), new GardenDtos.SaveGardenRequest(
                "Ruộng Gò Cao", CropGroup.RICE, "Lúa ST25", new BigDecimal("7.50"),
                true, null, null, "Cần Thơ", "Ấp 2, Thới Lai", null, UPDATED_GARDEN_POLYGON));
        assertThat(editedBoundary.status()).isEqualTo(GardenReviewStatus.PENDING_REVIEW);
    }

    @Test
    void enforcesNoFlyZonePhotoCountRejectionReasonAnd403Ownership() {
        Actor farmerActor = new Actor(farmer.getId(), Role.FARMER);
        Actor otherActor = new Actor(otherFarmer.getId(), Role.FARMER);
        Actor adminActor = new Actor(admin.getId(), Role.ADMIN);

        var draft = gardenService.createGardenDraft(farmerActor, new GardenDtos.SaveGardenRequest(
                "Vườn Xoài Ven Sông", CropGroup.FRUIT_TREE, "Xoài Cát", new BigDecimal("4.80"),
                false, null, null, "Đồng Tháp", "Cao Lãnh", null, SAMPLE_GARDEN_POLYGON));

        // Ownership 403
        Throwable foreignAccess = catchThrowable(() -> gardenService.getMyGarden(otherActor, draft.id()));
        assertThat(foreignAccess).isInstanceOf(ApiException.class);
        assertThat(((ApiException) foreignAccess).getStatus()).isEqualTo(HttpStatus.FORBIDDEN);

        // BPMN 5: ảnh không có GPS bị từ chối, không tự điền tâm vườn
        for (Double[] gps : new Double[][]{{null, null}, {10.0410, null}, {null, 105.7410}}) {
            Throwable noGps = catchThrowable(() -> gardenService.addGardenPhoto(farmerActor, draft.id(),
                    new GardenDtos.AddGardenPhotoRequest(
                            StorageKeys.kycKey(farmer.getId(), "image/jpeg"), gps[0], gps[1], NOW)));
            assertThat(noGps).isInstanceOf(ApiException.class);
            assertThat(((ApiException) noGps).getCode()).isEqualTo("GARDEN_PHOTO_GPS_REQUIRED");
        }
        assertThat(photoStore).isEmpty();

        // E2: Ảnh ngoài ranh không được tính -> chặn gửi khi < 2 ảnh trong ranh
        String outsideKey = StorageKeys.kycKey(farmer.getId(), "image/jpeg");
        var outsidePhoto = gardenService.addGardenPhoto(farmerActor, draft.id(),
                new GardenDtos.AddGardenPhotoRequest(outsideKey, 10.0500, 105.7600, NOW));
        assertThat(outsidePhoto.insidePolygon()).isFalse();

        Throwable tooFewPhotos = catchThrowable(() -> gardenService.submitGardenForReview(farmerActor, draft.id()));
        assertThat(tooFewPhotos).isInstanceOf(ApiException.class);
        assertThat(((ApiException) tooFewPhotos).getCode()).isEqualTo("INSUFFICIENT_GARDEN_PHOTOS");

        // E1: Tạo vùng cấm bay chồng lấn -> chặn gửi ngay với NO_FLY_ZONE_VIOLATION
        adminGardenService.createNoFlyZone(adminActor, new GardenDtos.SaveNoFlyZoneRequest(
                "Khu vực sân bay", "Cấm bay vĩnh viễn", OVERLAPPING_NFZ_POLYGON,
                LocalDate.of(2026, 1, 1), null, true), "127.0.0.1");

        Throwable nfzError = catchThrowable(() -> gardenService.submitGardenForReview(farmerActor, draft.id()));
        assertThat(nfzError).isInstanceOf(ApiException.class);
        assertThat(((ApiException) nfzError).getCode()).isEqualTo("NO_FLY_ZONE_VIOLATION");

        // Bản nháp chưa gửi thì quản lý không duyệt hay từ chối được
        Throwable notSent = catchThrowable(() -> adminGardenService.reviewGarden(
                adminActor, draft.id(),
                new GardenDtos.ReviewGardenRequest(ReviewDecision.REJECTED, "Ảnh mờ", null), "127.0.0.1"));
        assertThat(((ApiException) notSent).getCode()).isEqualTo("GARDEN_NOT_PENDING");
        fieldStore.get(draft.id()).markPendingReview(NOW);

        // E3: Từ chối không có lý do -> lỗi 400; có lý do -> REJECTED
        Throwable missingReason = catchThrowable(() -> adminGardenService.reviewGarden(
                adminActor, draft.id(),
                new GardenDtos.ReviewGardenRequest(ReviewDecision.REJECTED, "   ", null), "127.0.0.1"));
        assertThat(missingReason).isInstanceOf(ApiException.class);
        assertThat(((ApiException) missingReason).getCode()).isEqualTo("REJECTION_REASON_REQUIRED");

        var rejected = adminGardenService.reviewGarden(
                adminActor, draft.id(),
                new GardenDtos.ReviewGardenRequest(ReviewDecision.REJECTED, "Ranh lấn sang đất hàng xóm", null),
                "127.0.0.1");
        assertThat(rejected.status()).isEqualTo(GardenReviewStatus.REJECTED);
        assertThat(rejected.rejectionReason()).isEqualTo("Ranh lấn sang đất hàng xóm");
    }
}
