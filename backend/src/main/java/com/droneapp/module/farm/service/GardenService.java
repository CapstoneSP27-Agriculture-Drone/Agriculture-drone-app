package com.droneapp.module.farm.service;

import com.droneapp.module.farm.dto.GardenDtos;
import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.GardenPhoto;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.repository.FarmRepository;
import com.droneapp.module.farm.repository.FieldRepository;
import com.droneapp.module.farm.repository.GardenPhotoRepository;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Nghiệp vụ Luồng 2 — Khai báo & Xác thực Vườn/Ruộng (Customer Mobile API).
 */
@Service
public class GardenService {
    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public static final double AREA_TOLERANCE_RATIO = 0.20;
    public static final int MIN_GARDEN_PHOTOS = 2;

    private final UserRepository users;
    private final FarmRepository farms;
    private final FieldRepository fields;
    private final GardenPhotoRepository photos;
    private final NoFlyZoneRepository noFlyZones;
    private final AuditLogRepository auditLogs;
    private final ObjectStorage storage;
    private final ObjectMapper json;
    private final Clock clock;

    public GardenService(UserRepository users,
            FarmRepository farms,
            FieldRepository fields,
            GardenPhotoRepository photos,
            NoFlyZoneRepository noFlyZones,
            AuditLogRepository auditLogs,
            ObjectStorage storage,
            ObjectMapper json,
            Clock clock) {
        this.users = users;
        this.farms = farms;
        this.fields = fields;
        this.photos = photos;
        this.noFlyZones = noFlyZones;
        this.auditLogs = auditLogs;
        this.storage = storage;
        this.json = json;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<GardenDtos.GardenResponse> listMyGardens(Actor actor, GardenReviewStatus status) {
        UUID userId = Objects.requireNonNull(actor.userId());
        List<Field> items = status == null
                ? fields.findAllByFarmerId(userId)
                : fields.findAllByFarmerIdAndStatus(userId, status);
        return items.stream().map(this::toGardenResponse).toList();
    }

    @Transactional(readOnly = true)
    public GardenDtos.GardenResponse getMyGarden(Actor actor, UUID gardenId) {
        Field field = requireOwnedField(Objects.requireNonNull(actor.userId()), Objects.requireNonNull(gardenId));
        return toGardenResponse(field);
    }

    @Transactional(readOnly = true)
    public List<GardenDtos.NoFlyZoneResponse> listActiveNoFlyZones() {
        LocalDate today = LocalDate.ofInstant(clock.instant(), VN_ZONE);
        return noFlyZones.findByActiveTrueAndDeletedAtIsNull().stream()
                .filter(z -> z.isEffectiveOn(today))
                .map(GardenService::toNoFlyZoneResponse)
                .toList();
    }

    @Transactional
    public GardenDtos.GardenResponse createGardenDraft(Actor actor, GardenDtos.SaveGardenRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        Instant now = clock.instant();
        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.polygonGeoJson());
        MismatchResult mismatch = evaluateAreaMismatch(request.declaredAreaHa(), metrics.areaHa());

        Farm farm = farms.findFirstByFarmerIdAndDeletedAtIsNullOrderByCreatedAtAsc(userId)
                .orElseGet(() -> farms.save(new Farm(
                        user,
                        resolveDefaultFarmName(user),
                        trimToNull(request.province()),
                        trimToNull(request.addressText()),
                        "Nông trại mặc định của khách hàng",
                        now)));

        String code = generateFieldCode();
        Field field = new Field(farm, code, request.name().strip(), metrics.normalizedGeoJson(), now);
        field.updateGardenDetails(
                request.name().strip(),
                request.cropGroup(),
                request.cropType().strip(),
                request.declaredAreaHa().setScale(4, RoundingMode.HALF_UP),
                metrics.areaHa(),
                metrics.perimeterM(),
                mismatch.ratio(),
                mismatch.flagged(),
                request.difficultTerrain(),
                trimToNull(request.province()),
                request.addressText().strip(),
                trimToNull(request.note()),
                metrics.normalizedGeoJson(),
                metrics.centroidLat(),
                metrics.centroidLng(),
                now);
        fields.save(field);
        return toGardenResponse(field);
    }

    @Transactional
    public GardenDtos.GardenResponse updateGarden(Actor actor, UUID gardenId, GardenDtos.SaveGardenRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        Instant now = clock.instant();

        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.polygonGeoJson());
        MismatchResult mismatch = evaluateAreaMismatch(request.declaredAreaHa(), metrics.areaHa());

        String oldBoundary = field.getBoundaryGeojson();
        boolean boundaryChanged = !metrics.normalizedGeoJson().equals(oldBoundary);
        boolean cropChanged = field.getCropGroup() != request.cropGroup()
                || !Objects.equals(field.getCropType(), request.cropType().strip());
        boolean terrainChanged = field.isDifficultTerrain() != request.difficultTerrain();
        GardenReviewStatus oldStatus = field.getReviewStatus();

        field.updateGardenDetails(
                request.name().strip(),
                request.cropGroup(),
                request.cropType().strip(),
                request.declaredAreaHa().setScale(4, RoundingMode.HALF_UP),
                metrics.areaHa(),
                metrics.perimeterM(),
                mismatch.ratio(),
                mismatch.flagged(),
                request.difficultTerrain(),
                trimToNull(request.province()),
                request.addressText().strip(),
                trimToNull(request.note()),
                metrics.normalizedGeoJson(),
                metrics.centroidLat(),
                metrics.centroidLng(),
                now);

        // Nếu ranh giới đổi -> tính lại inside_polygon cho tất cả ảnh hiện có của vườn
        if (boundaryChanged) {
            List<GardenPhoto> existingPhotos = photos.findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(field.getId());
            for (GardenPhoto p : existingPhotos) {
                boolean inside = GeoPolygonMath.isPointInsideOrNearPolygon(p.getLat(), p.getLng(), metrics.vertices());
                p.updateInsidePolygon(inside);
            }
            photos.saveAll(Objects.requireNonNull(existingPhotos));
        }

        // #14: Sửa ranh giới, loại cây hoặc địa hình khó trên vườn đã APPROVED -> phải duyệt lại (PENDING_REVIEW)
        if (oldStatus == GardenReviewStatus.APPROVED && (boundaryChanged || cropChanged || terrainChanged)) {
            if (boundaryChanged) {
                ensureNotIntersectingNoFlyZone(metrics.vertices(), LocalDate.ofInstant(now, VN_ZONE));
            }
            field.markPendingReview(now);
            recordUserAudit(user, "GARDEN_REQUEUE_AFTER_CRITICAL_EDIT", field.getId(),
                    oldStatus.name(), GardenReviewStatus.PENDING_REVIEW.name(),
                    "Khách chỉnh sửa thông tin quan trọng (ranh giới / loại cây / địa hình khó) của vườn đã duyệt", now);
        }

        fields.save(field);
        return toGardenResponse(field);
    }

    @Transactional
    public GardenDtos.GardenPhotoResponse addGardenPhoto(Actor actor, UUID gardenId,
            GardenDtos.AddGardenPhotoRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        String key = request.storageKey().strip();
        if (!StorageKeys.isKycKeyOf(userId, key) || !storage.exists(ObjectStorage.Visibility.PRIVATE, key)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_GARDEN_PHOTO",
                    "Ảnh chụp thực địa không hợp lệ hoặc chưa được tải lên kho bảo mật của tài khoản.");
        }

        List<GeoPolygonMath.Point> vertices = GeoPolygonMath.parsePolygonVertices(json, field.getBoundaryGeojson());
        // #15: Chỉ đánh dấu inside=true khi ảnh có tọa độ GPS thực và tọa độ đó nằm trong/gần ranh vườn
        boolean hasGps = request.lat() != null && request.lng() != null;
        double resolvedLat = hasGps
                ? request.lat()
                : (field.getCentroidLat() != null ? field.getCentroidLat() : vertices.get(0).lat());
        double resolvedLng = hasGps
                ? request.lng()
                : (field.getCentroidLng() != null ? field.getCentroidLng() : vertices.get(0).lng());
        boolean inside = hasGps && GeoPolygonMath.isPointInsideOrNearPolygon(resolvedLat, resolvedLng, vertices);
        Instant now = clock.instant();
        Instant takenAt = request.takenAt() != null ? request.takenAt() : now;

        GardenPhoto photo = new GardenPhoto(field, user, key, resolvedLat, resolvedLng, takenAt, inside, now);
        photos.save(photo);
        return toPhotoResponse(photo);
    }

    @Transactional
    public void deleteGardenPhoto(Actor actor, UUID gardenId, UUID photoId) {
        UUID userId = Objects.requireNonNull(actor.userId());
        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        GardenPhoto photo = photos.findByIdAndFieldIdAndDeletedAtIsNull(Objects.requireNonNull(photoId), field.getId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "GARDEN_PHOTO_NOT_FOUND",
                        "Không tìm thấy ảnh vườn."));
        photo.softDelete(clock.instant());
        photos.save(photo);
    }

    @Transactional
    public GardenDtos.GardenResponse submitGardenForReview(Actor actor, UUID gardenId) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        if (!user.isKycApproved()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "KYC_REQUIRED",
                    "Bạn cần hoàn tất và được duyệt xác thực danh tính (KYC) trước khi gửi duyệt vườn.");
        }

        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        if (field.getReviewStatus() == GardenReviewStatus.APPROVED) {
            return toGardenResponse(field);
        }

        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, VN_ZONE);
        List<GeoPolygonMath.Point> vertices = GeoPolygonMath.parsePolygonVertices(json, field.getBoundaryGeojson());

        // Kiểm tra vùng cấm bay lần 1 (E1 Luồng 2): giao cắt -> chặn gửi
        ensureNotIntersectingNoFlyZone(vertices, today);

        // Kiểm tra tối thiểu 2 ảnh chụp Camera có GPS nằm trong ranh (E2 Luồng 2)
        List<GardenPhoto> fieldPhotos = photos.findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(field.getId());
        long validInsidePhotos = fieldPhotos.stream().filter(p -> p.isInsidePolygon()).count();
        if (validInsidePhotos < MIN_GARDEN_PHOTOS) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INSUFFICIENT_GARDEN_PHOTOS",
                    "Cần tối thiểu " + MIN_GARDEN_PHOTOS
                            + " ảnh chụp trực tiếp tại vườn có tọa độ GPS nằm trong ranh giới (hiện có "
                            + validInsidePhotos + "/" + MIN_GARDEN_PHOTOS + " ảnh hợp lệ).");
        }

        String oldStatus = field.getReviewStatus().name();
        field.markPendingReview(now);
        fields.save(field);

        recordUserAudit(user, "GARDEN_SUBMITTED", field.getId(),
                oldStatus, GardenReviewStatus.PENDING_REVIEW.name(),
                "Khách hàng gửi hồ sơ vườn chờ duyệt online", now);

        return toGardenResponse(field);
    }

    @Transactional
    public void deleteGarden(Actor actor, UUID gardenId) {
        UUID userId = Objects.requireNonNull(actor.userId());
        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        if (field.getReviewStatus() == GardenReviewStatus.APPROVED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CANNOT_DELETE_APPROVED_GARDEN",
                    "Không thể xóa vườn đã được duyệt online.");
        }
        field.softDelete(clock.instant());
        fields.save(field);
    }

    public void ensureNotIntersectingNoFlyZone(List<GeoPolygonMath.Point> gardenVertices, LocalDate date) {
        List<NoFlyZone> activeZones = noFlyZones.findByActiveTrueAndDeletedAtIsNull();
        for (NoFlyZone zone : activeZones) {
            if (!zone.isEffectiveOn(date)) {
                continue;
            }
            List<GeoPolygonMath.Point> zoneVertices = GeoPolygonMath.parsePolygonVertices(json,
                    zone.getGeometryGeojson());
            if (GeoPolygonMath.polygonsIntersect(gardenVertices, zoneVertices)) {
                throw new ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "NO_FLY_ZONE_VIOLATION",
                        "Ranh giới vườn giao cắt với vùng cấm bay đang hiệu lực: " + zone.getName()
                                + ". Vui lòng vẽ lại ranh hoặc chọn thửa ruộng khác.");
            }
        }
    }

    public GardenDtos.GardenResponse toGardenResponse(Field field) {
        List<GardenPhoto> photoEntities = photos.findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(field.getId());
        List<GardenDtos.GardenPhotoResponse> photoDtos = photoEntities.stream()
                .map(GardenService::toPhotoResponse)
                .toList();
        int validCount = (int) photoEntities.stream().filter(p -> p.isInsidePolygon()).count();
        User owner = field.getFarm().getFarmer();

        return new GardenDtos.GardenResponse(
                field.getId(),
                owner.getId(),
                owner.getFullName(),
                owner.getPhone(),
                field.getCode(),
                field.getName(),
                field.getCropGroup(),
                field.getCropType(),
                field.getDeclaredAreaHa(),
                field.getMeasuredAreaHa(),
                field.getPerimeterM(),
                field.getAreaMismatchRatio(),
                field.isAreaMismatchFlagged(),
                field.isDifficultTerrain(),
                field.getProvince(),
                field.getAddressText(),
                field.getNote(),
                field.getBoundaryGeojson(),
                field.getCentroidLat(),
                field.getCentroidLng(),
                field.getReviewStatus(),
                field.getRejectionReason(),
                field.getReviewedAt(),
                validCount,
                photoDtos,
                field.getCreatedAt(),
                field.getUpdatedAt());
    }

    public static GardenDtos.GardenPhotoResponse toPhotoResponse(GardenPhoto photo) {
        return new GardenDtos.GardenPhotoResponse(
                photo.getId(),
                photo.getStorageKey(),
                photo.getLat(),
                photo.getLng(),
                photo.getTakenAt(),
                photo.isInsidePolygon(),
                photo.getCreatedAt());
    }

    public static GardenDtos.NoFlyZoneResponse toNoFlyZoneResponse(NoFlyZone zone) {
        return new GardenDtos.NoFlyZoneResponse(
                zone.getId(),
                zone.getName(),
                zone.getDescription(),
                zone.getGeometryGeojson(),
                zone.getValidFrom(),
                zone.getValidTo(),
                zone.isActive(),
                zone.getCreatedAt(),
                zone.getUpdatedAt());
    }

    private Field requireOwnedField(UUID userId, UUID gardenId) {
        Field field = fields.findById(Objects.requireNonNull(gardenId))
                .filter(f -> f.getDeletedAt() == null)
                .orElseThrow(GardenService::gardenNotFound);
        if (!field.getFarm().getFarmer().getId().equals(userId)) {
            throw forbiddenGardenAccess();
        }
        return field;
    }

    private Field requireOwnedFieldLocked(UUID userId, UUID gardenId) {
        Field field = fields.lockById(gardenId).orElseThrow(GardenService::gardenNotFound);
        if (!field.getFarm().getFarmer().getId().equals(userId)) {
            throw forbiddenGardenAccess();
        }
        return field;
    }

    private void recordUserAudit(User actorUser, String action, UUID entityId,
            String oldStatus, String newStatus, String reason, Instant now) {
        ActorType actorType = actorUser.getRole() == Role.PARTNER ? ActorType.PARTNER : ActorType.FARMER;
        auditLogs.save(new AuditLog(
                actorUser,
                actorType,
                action,
                "GARDEN",
                entityId,
                toJson(Map.of("reviewStatus", oldStatus)),
                toJson(Map.of("reviewStatus", newStatus)),
                reason,
                null,
                now));
    }

    private String toJson(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            return "{}";
        }
    }

    private record MismatchResult(BigDecimal ratio, boolean flagged) {
    }

    private static MismatchResult evaluateAreaMismatch(BigDecimal declaredAreaHa, BigDecimal measuredAreaHa) {
        if (declaredAreaHa == null || declaredAreaHa.doubleValue() <= 0
                || measuredAreaHa == null || measuredAreaHa.doubleValue() <= 0) {
            return new MismatchResult(BigDecimal.ZERO, false);
        }
        double ratio = Math.abs(measuredAreaHa.doubleValue() - declaredAreaHa.doubleValue())
                / declaredAreaHa.doubleValue();
        BigDecimal rounded = BigDecimal.valueOf(ratio).setScale(4, RoundingMode.HALF_UP);
        return new MismatchResult(rounded, ratio > AREA_TOLERANCE_RATIO);
    }

    private static void ensureActiveCustomer(User user) {
        if (!user.isActive()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_LOCKED", "Tài khoản của bạn đã bị khóa.");
        }
        if (user.getRole() == Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ADMIN_USE_WEB_ONLY",
                    "Tài khoản quản lý không tạo vườn trên ứng dụng khách hàng.");
        }
    }

    private static String resolveDefaultFarmName(User user) {
        String name = user.getFullName();
        return (name == null || name.isBlank()) ? "Nông trại của tôi" : "Nông trại " + name.strip();
    }

    private static String generateFieldCode() {
        return "GDN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    }

    private static String trimToNull(String raw) {
        if (raw == null)
            return null;
        String trimmed = raw.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static ApiException gardenNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "GARDEN_NOT_FOUND",
                "Không tìm thấy thông tin thửa ruộng / mảnh vườn.");
    }

    public static ApiException forbiddenGardenAccess() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN_GARDEN_ACCESS",
                "Bạn không có quyền truy cập hoặc chỉnh sửa vườn của người dùng khác.");
    }

}
