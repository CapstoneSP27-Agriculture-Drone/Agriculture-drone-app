package com.droneapp.module.farm.service;

import com.droneapp.module.farm.dto.GardenDtos;
import com.droneapp.module.farm.entity.Farm;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.GardenPhoto;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.enums.TerrainObstacle;
import com.droneapp.module.farm.repository.FarmRepository;
import com.droneapp.module.farm.repository.FieldRepository;
import com.droneapp.module.farm.repository.GardenPhotoRepository;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.MissingNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Nghiệp vụ Luồng 2 — Khai báo & Xác thực Vườn/Ruộng (Customer Mobile API).
 */
@Service
public class GardenService {
    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public static final double AREA_TOLERANCE_RATIO = 0.20;
    public static final double OVERLAP_TOLERANCE_RATIO = 0.05;
    public static final int MIN_GARDEN_PHOTOS = 2;
    private static final String OTHER_OBSTACLE = "OTHER";
    /** Giới hạn của cột area_mismatch_ratio NUMERIC(8, 4). */
    private static final double MAX_STORED_MISMATCH_RATIO = 9999.9999;

    private final UserRepository users;
    private final FarmRepository farms;
    private final FieldRepository fields;
    private final GardenPhotoRepository photos;
    private final NoFlyZoneRepository noFlyZones;
    private final AuditLogRepository auditLogs;
    private final NotificationRepository notifications;
    private final ObjectStorage storage;
    private final ObjectMapper json;
    private final Clock clock;

    public GardenService(UserRepository users,
            FarmRepository farms,
            FieldRepository fields,
            GardenPhotoRepository photos,
            NoFlyZoneRepository noFlyZones,
            AuditLogRepository auditLogs,
            NotificationRepository notifications,
            ObjectStorage storage,
            ObjectMapper json,
            Clock clock) {
        this.users = users;
        this.farms = farms;
        this.fields = fields;
        this.photos = photos;
        this.noFlyZones = noFlyZones;
        this.auditLogs = auditLogs;
        this.notifications = notifications;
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

    /** BPMN M_Thêm Vườn 3.3: đo lại diện tích, kiểm tra vùng cấm bay và chồng vườn ngay sau khi vẽ ranh. */
    @Transactional(readOnly = true)
    public GardenDtos.BoundaryCheckResponse checkBoundary(Actor actor, GardenDtos.CheckBoundaryRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        ensureActiveCustomer(users.findById(userId).orElseThrow(UserService::notFound));
        if (request.gardenId() != null) {
            requireOwnedField(userId, request.gardenId());
        }

        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.polygonGeoJson());
        MismatchResult mismatch = evaluateAreaMismatch(request.declaredAreaHa(), metrics.areaHa());
        return new GardenDtos.BoundaryCheckResponse(
                metrics.areaHa(),
                metrics.perimeterM(),
                mismatch.ratio(),
                mismatch.flagged(),
                findBoundaryIssues(userId, request.gardenId(), metrics));
    }

    @Transactional
    public GardenDtos.GardenResponse createGardenDraft(Actor actor, GardenDtos.SaveGardenRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        Instant now = clock.instant();
        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.polygonGeoJson());
        MismatchResult mismatch = evaluateAreaMismatch(request.declaredAreaHa(), metrics.areaHa());

        ensureBoundaryUsable(userId, null, metrics);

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
        applyObstacles(field, request);
        fields.save(field);
        return toGardenResponse(field);
    }

    @Transactional
    public GardenDtos.GardenResponse updateGarden(Actor actor, UUID gardenId, GardenDtos.SaveGardenRequest request) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        ensureNotUnderReview(field);
        Instant now = clock.instant();

        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.polygonGeoJson());
        MismatchResult mismatch = evaluateAreaMismatch(request.declaredAreaHa(), metrics.areaHa());

        GardenReviewStatus oldStatus = field.getReviewStatus();
        boolean approved = oldStatus == GardenReviewStatus.APPROVED;
        // So theo tọa độ: cột jsonb trả về chuỗi có khoảng trắng khác nên so chuỗi luôn lệch
        boolean boundaryChanged = !metrics.vertices()
                .equals(GeoPolygonMath.parsePolygonVertices(json, field.getBoundaryGeojson()));
        boolean cropChanged = request.cropGroup() != field.getCropGroup()
                || !request.cropType().strip().equals(trimToNull(field.getCropType()));
        boolean terrainChanged = isTerrainChanged(field, request);

        // BPMN 13.1: đang có đơn thì chỉ sửa được tên và ghi chú
        if (boundaryChanged || cropChanged || terrainChanged || isAreaOrAddressChanged(field, request)) {
            ensureNoOpenOrder(field);
        }
        // Vườn đã duyệt được kiểm tra đủ điều kiện gửi duyệt ở cuối hàm, trong đó có ranh
        if (boundaryChanged && !approved) {
            ensureBoundaryUsable(userId, field.getId(), metrics);
        }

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
        // Quản lý có thể đã chốt địa hình khác khách khai: khách không đổi địa hình thì giữ vật cản đã khai
        if (!approved || terrainChanged) {
            applyObstacles(field, request);
        }

        // Nếu ranh giới đổi -> tính lại inside_polygon cho tất cả ảnh hiện có của vườn
        if (boundaryChanged) {
            List<GardenPhoto> existingPhotos = photos.findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(field.getId());
            for (GardenPhoto p : existingPhotos) {
                boolean inside = GeoPolygonMath.isPointInsideOrNearPolygon(p.getLat(), p.getLng(), metrics.vertices());
                p.updateInsidePolygon(inside);
            }
            photos.saveAll(Objects.requireNonNull(existingPhotos));
        }

        // BPMN 13.3: đổi ranh, cây hoặc địa hình thì kiểm tra lại như lúc gửi duyệt rồi chờ duyệt lại.
        // Chưa đạt thì cả lần sửa bị hủy, vườn vẫn "Đã duyệt" như cũ.
        if (approved && (boundaryChanged || cropChanged || terrainChanged)) {
            ensureReadyForReview(user, field);
            field.markPendingReview(now);
            List<String> changes = new ArrayList<>();
            if (boundaryChanged) changes.add("ranh");
            if (cropChanged) changes.add("loại cây");
            if (terrainChanged) changes.add("địa hình");
            recordUserAudit(user, "GARDEN_REQUEUE_AFTER_EDIT", field.getId(),
                    oldStatus.name(), GardenReviewStatus.PENDING_REVIEW.name(),
                    "Khách sửa vườn đã duyệt: " + String.join(", ", changes), now);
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
        ensureNotUnderReview(field);
        ensureNoOpenOrder(field);
        String key = request.storageKey().strip();
        if (!StorageKeys.isKycKeyOf(userId, key) || !storage.exists(ObjectStorage.Visibility.PRIVATE, key)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_GARDEN_PHOTO",
                    "Ảnh chụp thực địa không hợp lệ hoặc chưa được tải lên kho bảo mật của tài khoản.");
        }

        if (request.lat() == null || request.lng() == null) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "GARDEN_PHOTO_GPS_REQUIRED",
                    "Ảnh thiếu vị trí GPS. Hãy bật GPS và chụp lại ảnh tại vườn.");
        }

        List<GeoPolygonMath.Point> vertices = GeoPolygonMath.parsePolygonVertices(json, field.getBoundaryGeojson());
        boolean inside = GeoPolygonMath.isPointInsideOrNearPolygon(request.lat(), request.lng(), vertices);
        Instant now = clock.instant();
        Instant takenAt = request.takenAt() != null ? request.takenAt() : now;

        GardenPhoto photo = new GardenPhoto(field, user, key, request.lat(), request.lng(), takenAt, inside, now);
        photos.save(photo);
        return toPhotoResponse(photo);
    }

    @Transactional
    public void deleteGardenPhoto(Actor actor, UUID gardenId, UUID photoId) {
        UUID userId = Objects.requireNonNull(actor.userId());
        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        ensureNotUnderReview(field);
        ensureNoOpenOrder(field);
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

        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        if (field.getReviewStatus() == GardenReviewStatus.APPROVED) {
            return toGardenResponse(field);
        }

        ensureReadyForReview(user, field);

        Instant now = clock.instant();
        String oldStatus = field.getReviewStatus().name();
        field.markPendingReview(now);
        fields.save(field);

        recordUserAudit(user, "GARDEN_SUBMITTED", field.getId(),
                oldStatus, GardenReviewStatus.PENDING_REVIEW.name(),
                "Khách hàng gửi hồ sơ vườn chờ duyệt online", now);

        return toGardenResponse(field);
    }

    /** BPMN M_Thêm Vườn 7.2: khách rút vườn đang chờ duyệt về "Nháp" để sửa, sau đó phải gửi duyệt lại. */
    @Transactional
    public GardenDtos.GardenResponse withdrawGarden(Actor actor, UUID gardenId) {
        UUID userId = Objects.requireNonNull(actor.userId());
        User user = users.findById(userId).orElseThrow(UserService::notFound);
        ensureActiveCustomer(user);

        Field field = requireOwnedFieldLocked(userId, Objects.requireNonNull(gardenId));
        GardenReviewStatus oldStatus = field.getReviewStatus();
        if (oldStatus == GardenReviewStatus.DRAFT) {
            return toGardenResponse(field);
        }
        if (oldStatus != GardenReviewStatus.PENDING_REVIEW) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "GARDEN_ALREADY_REVIEWED",
                    oldStatus == GardenReviewStatus.APPROVED
                            ? "Vườn vừa được quản lý duyệt nên không rút về được nữa."
                            : "Quản lý vừa từ chối vườn này. Hãy xem lý do, sửa rồi gửi duyệt lại.");
        }

        Instant now = clock.instant();
        field.markDraft(now);
        fields.save(field);
        recordUserAudit(user, "GARDEN_WITHDRAWN", field.getId(),
                oldStatus.name(), GardenReviewStatus.DRAFT.name(),
                "Khách hàng rút vườn đang chờ duyệt về nháp để sửa", now);
        return toGardenResponse(field);
    }

    /** Vườn không được đổi trong lúc quản lý đang xem, để quản lý không duyệt nhầm nội dung khác. */
    private static void ensureNotUnderReview(Field field) {
        if (field.getReviewStatus() == GardenReviewStatus.PENDING_REVIEW) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "GARDEN_UNDER_REVIEW",
                    "Vườn đang chờ duyệt nên chưa sửa được. Hãy rút về nháp trước khi sửa.");
        }
    }

    private boolean isLockedByOrder(Field field) {
        return field.getReviewStatus() == GardenReviewStatus.APPROVED && fields.hasOpenOrder(field.getId());
    }

    private void ensureNoOpenOrder(Field field) {
        if (isLockedByOrder(field)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "GARDEN_HAS_OPEN_ORDER",
                    "Vườn đang có đơn nên chỉ sửa được tên và ghi chú. Đơn kết thúc rồi bạn sửa các mục khác.");
        }
    }

    /** obstacles null nghĩa là app cũ không gửi vật cản, khi đó chỉ so câu trả lời khó hay không. */
    private boolean isTerrainChanged(Field field, GardenDtos.SaveGardenRequest request) {
        if (request.difficultTerrain() != field.isDifficultTerrain()) {
            return true;
        }
        return request.difficultTerrain() && request.obstacles() != null
                && (!request.obstacles().equals(readObstacles(field))
                        || !Objects.equals(trimToNull(request.obstacleNote()), readObstacleNote(field)));
    }

    private static boolean isAreaOrAddressChanged(Field field, GardenDtos.SaveGardenRequest request) {
        BigDecimal declared = request.declaredAreaHa().setScale(4, RoundingMode.HALF_UP);
        return field.getDeclaredAreaHa() == null || declared.compareTo(field.getDeclaredAreaHa()) != 0
                || !Objects.equals(trimToNull(request.province()), trimToNull(field.getProvince()))
                || !Objects.equals(trimToNull(request.addressText()), trimToNull(field.getAddressText()));
    }

    /**
     * BPMN M_Thêm Vườn 6.1: kiểm tra hết các điều kiện rồi mới báo, để khách biết mọi mục cần bổ sung trong một lần.
     * Lỗi mang mã của mục đầu tiên; fieldErrors chứa đủ các mục theo dạng mã -> nội dung.
     */
    private void ensureReadyForReview(User user, Field field) {
        HttpStatus status = null;
        Map<String, String> issues = new LinkedHashMap<>();

        if (!user.isKycApproved()) {
            status = HttpStatus.FORBIDDEN;
            issues.put("KYC_REQUIRED",
                    "Bạn cần hoàn tất và được duyệt xác thực danh tính (KYC) trước khi gửi duyệt vườn.");
        }

        // Kiểm tra lại dù đã qua bước vẽ: vùng cấm hoặc vườn khác có thể xuất hiện sau khi khách lưu nháp
        for (GardenDtos.BoundaryIssue issue : findBoundaryIssues(user.getId(), field.getId(),
                GeoPolygonMath.parseAndMeasure(json, field.getBoundaryGeojson()))) {
            status = status == null ? HttpStatus.UNPROCESSABLE_ENTITY : status;
            issues.merge(issue.code(), issue.message(), (a, b) -> a + "\n" + b);
        }

        List<GardenPhoto> fieldPhotos = photos.findByFieldIdAndDeletedAtIsNullOrderByCreatedAtAsc(field.getId());
        long validInsidePhotos = fieldPhotos.stream().filter(p -> p.isInsidePolygon()).count();
        if (validInsidePhotos < MIN_GARDEN_PHOTOS) {
            status = status == null ? HttpStatus.BAD_REQUEST : status;
            issues.put("INSUFFICIENT_GARDEN_PHOTOS",
                    "Cần tối thiểu " + MIN_GARDEN_PHOTOS
                            + " ảnh chụp trực tiếp tại vườn có tọa độ GPS nằm trong ranh giới (hiện có "
                            + validInsidePhotos + "/" + MIN_GARDEN_PHOTOS + " ảnh hợp lệ).");
        }

        if (status != null) {
            Map.Entry<String, String> first = issues.entrySet().iterator().next();
            throw new ApiException(status, first.getKey(), first.getValue(), issues);
        }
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

    private List<GardenDtos.BoundaryIssue> findBoundaryIssues(UUID userId, UUID gardenId,
            GeoPolygonMath.PolygonMetrics metrics) {
        if (GeoPolygonMath.isSelfIntersecting(metrics.vertices())) {
            return List.of(new GardenDtos.BoundaryIssue("GARDEN_BOUNDARY_SELF_INTERSECTING",
                    "Các cạnh ranh đang cắt chéo nhau. Vui lòng chấm lại các mốc theo thứ tự đi vòng quanh vườn."));
        }

        List<GardenDtos.BoundaryIssue> issues = new ArrayList<>();
        try {
            ensureNotIntersectingNoFlyZone(metrics.vertices(), LocalDate.ofInstant(clock.instant(), VN_ZONE));
        } catch (ApiException ex) {
            issues.add(new GardenDtos.BoundaryIssue(ex.getCode(), ex.getMessage()));
        }

        UUID excludedId = gardenId != null ? gardenId : new UUID(0, 0);
        for (FieldRepository.OverlappingGarden other : fields.findOverlapping(
                metrics.normalizedGeoJson(), excludedId, OVERLAP_TOLERANCE_RATIO)) {
            // Không lộ tên vườn của khách khác
            String label = userId.equals(other.getFarmerId())
                    ? "vườn \"" + other.getName() + "\" của bạn"
                    : "vườn của khách hàng khác";
            GardenDtos.BoundaryIssue issue = new GardenDtos.BoundaryIssue("GARDEN_OVERLAP",
                    "Ranh đang chồng lên " + label + ". Vui lòng vẽ lại ranh.");
            if (!issues.contains(issue)) {
                issues.add(issue);
            }
        }
        return issues;
    }

    private void ensureBoundaryUsable(UUID userId, UUID gardenId, GeoPolygonMath.PolygonMetrics metrics) {
        List<GardenDtos.BoundaryIssue> issues = findBoundaryIssues(userId, gardenId, metrics);
        if (!issues.isEmpty()) {
            GardenDtos.BoundaryIssue first = issues.get(0);
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, first.code(), first.message());
        }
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
                readObstacles(field),
                readObstacleNote(field),
                field.getProvince(),
                field.getAddressText(),
                field.getNote(),
                field.getBoundaryGeojson(),
                field.getCentroidLat(),
                field.getCentroidLng(),
                field.getReviewStatus(),
                field.getRejectionReason(),
                field.getReviewedAt(),
                readTerrainNotice(field, owner),
                isLockedByOrder(field),
                validCount,
                photoDtos,
                field.getCreatedAt(),
                field.getUpdatedAt());
    }

    /** Loại thông báo duyệt vườn khi quản lý sửa địa hình khách khai thành khó hoặc thành bình thường. */
    public static String terrainCorrectedType(boolean difficultTerrain) {
        return difficultTerrain ? "GARDEN_TERRAIN_SET_HARD" : "GARDEN_TERRAIN_SET_NORMAL";
    }

    /** BPMN M_Thêm Vườn 10.1: lời báo của lần duyệt gần nhất, chỉ khi địa hình vẫn đúng như quản lý đã chốt. */
    private String readTerrainNotice(Field field, User owner) {
        if (field.getReviewStatus() != GardenReviewStatus.APPROVED
                || field.getReviewedAt() == null) {
            return null;
        }
        return notifications.findFirstByUserIdAndRefIdAndTypeOrderByCreatedAtDesc(
                        owner.getId(), field.getId(), terrainCorrectedType(field.isDifficultTerrain()))
                .filter(n -> !n.getCreatedAt().isBefore(field.getReviewedAt()))
                .map(Notification::getBody)
                .orElse(null);
    }

    private void applyObstacles(Field field, GardenDtos.SaveGardenRequest request) {
        if (!request.difficultTerrain()) {
            field.updateObstacles(null);
        } else if (request.obstacles() != null) {
            List<Map<String, Object>> features = new ArrayList<>();
            for (TerrainObstacle obstacle : request.obstacles()) {
                features.add(obstacleFeature(Map.of("obstacle_type", obstacle.name())));
            }
            String note = trimToNull(request.obstacleNote());
            if (note != null) {
                features.add(obstacleFeature(Map.of("obstacle_type", OTHER_OBSTACLE, "description", note)));
            }
            field.updateObstacles(features.isEmpty()
                    ? null
                    : toJson(Map.of("type", "FeatureCollection", "features", features)));
        }
    }

    /** Khách chỉ khai loại vật cản, chưa chấm vị trí nên geometry để null. */
    private static Map<String, Object> obstacleFeature(Map<String, String> properties) {
        Map<String, Object> feature = new LinkedHashMap<>();
        feature.put("type", "Feature");
        feature.put("geometry", null);
        feature.put("properties", properties);
        return feature;
    }

    private Set<TerrainObstacle> readObstacles(Field field) {
        Set<TerrainObstacle> obstacles = EnumSet.noneOf(TerrainObstacle.class);
        for (JsonNode feature : obstacleFeatures(field)) {
            String type = feature.path("properties").path("obstacle_type").asText();
            // Cột này còn chứa được loại khác (POLE, NO_SPRAY_ZONE...) mà khách không khai
            for (TerrainObstacle known : TerrainObstacle.values()) {
                if (known.name().equals(type)) {
                    obstacles.add(known);
                }
            }
        }
        return obstacles;
    }

    private String readObstacleNote(Field field) {
        for (JsonNode feature : obstacleFeatures(field)) {
            JsonNode properties = feature.path("properties");
            if (OTHER_OBSTACLE.equals(properties.path("obstacle_type").asText())) {
                return trimToNull(properties.path("description").asText());
            }
        }
        return null;
    }

    private JsonNode obstacleFeatures(Field field) {
        if (field.getObstaclesGeojson() == null) {
            return MissingNode.getInstance();
        }
        try {
            return json.readTree(field.getObstaclesGeojson()).path("features");
        } catch (JsonProcessingException ex) {
            return MissingNode.getInstance();
        }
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

    /** Tỷ lệ lệch tính trên số đo từ ranh, giống web quản lý, vì tiền cũng tính theo số này. */
    private static MismatchResult evaluateAreaMismatch(BigDecimal declaredAreaHa, BigDecimal measuredAreaHa) {
        if (declaredAreaHa == null || declaredAreaHa.doubleValue() <= 0
                || measuredAreaHa == null || measuredAreaHa.doubleValue() <= 0) {
            return new MismatchResult(BigDecimal.ZERO, false);
        }
        double ratio = Math.abs(measuredAreaHa.doubleValue() - declaredAreaHa.doubleValue())
                / measuredAreaHa.doubleValue();
        BigDecimal rounded = BigDecimal.valueOf(Math.min(ratio, MAX_STORED_MISMATCH_RATIO)).setScale(4, RoundingMode.HALF_UP);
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
