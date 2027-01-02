package com.droneapp.module.admin.service;

import com.droneapp.module.farm.dto.GardenDtos;
import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.entity.NoFlyZone;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.repository.FieldRepository;
import com.droneapp.module.farm.repository.NoFlyZoneRepository;
import com.droneapp.module.farm.service.GardenService;
import com.droneapp.module.farm.service.GeoPolygonMath;
import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.Notification;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.PushStatus;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.NotificationRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.order.service.PlatformConfigService;
import com.droneapp.module.partner.enums.ReviewDecision;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Nghiệp vụ Quản trị Luồng 2 (Web Admin): Duyệt/Từ chối vườn & Quản lý Vùng cấm bay (NoFlyZone).
 */
@Service
public class AdminGardenService {
    private final UserRepository users;
    private final FieldRepository fields;
    private final NoFlyZoneRepository noFlyZones;
    private final AuditLogRepository auditLogs;
    private final NotificationRepository notifications;
    private final GardenService gardenService;
    private final PlatformConfigService config;
    private final ObjectMapper json;
    private final Clock clock;

    public AdminGardenService(UserRepository users,
                              FieldRepository fields,
                              NoFlyZoneRepository noFlyZones,
                              AuditLogRepository auditLogs,
                              NotificationRepository notifications,
                              GardenService gardenService,
                              PlatformConfigService config,
                              ObjectMapper json,
                              Clock clock) {
        this.users = users;
        this.fields = fields;
        this.noFlyZones = noFlyZones;
        this.auditLogs = auditLogs;
        this.notifications = notifications;
        this.gardenService = gardenService;
        this.config = config;
        this.json = json;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public GardenDtos.PageResponse<GardenDtos.GardenResponse> listGardens(
            GardenReviewStatus status, int page, int size) {
        var pageable = PageRequest.of(page, size);
        Page<Field> result = status == null
                ? fields.findAllActiveOrderByUpdatedAtDesc(pageable)
                : fields.findByReviewStatusOrderByUpdatedAtDesc(status, pageable);
        List<GardenDtos.GardenResponse> items = result.getContent().stream()
                .map(gardenService::toGardenResponse)
                .toList();
        return new GardenDtos.PageResponse<>(
                items, page, size, result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public GardenDtos.GardenResponse getGardenDetail(UUID gardenId) {
        Field field = fields.findById(Objects.requireNonNull(gardenId))
                .filter(f -> f.getDeletedAt() == null)
                .orElseThrow(GardenService::gardenNotFound);
        return gardenService.toGardenResponse(field);
    }

    @Transactional
    public GardenDtos.GardenResponse reviewGarden(Actor adminActor,
                                                  UUID gardenId,
                                                  GardenDtos.ReviewGardenRequest request,
                                                  String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        Field field = fields.lockById(Objects.requireNonNull(gardenId)).orElseThrow(GardenService::gardenNotFound);
        if (field.getReviewStatus() != GardenReviewStatus.PENDING_REVIEW) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "GARDEN_NOT_PENDING",
                    "Vườn không còn chờ duyệt. Danh sách đã thay đổi, hãy tải lại."
            );
        }
        Instant now = clock.instant();
        String oldStatus = field.getReviewStatus().name();

        if (request.decision() == ReviewDecision.APPROVED) {
            List<GeoPolygonMath.Point> vertices = GeoPolygonMath.parsePolygonVertices(json, field.getBoundaryGeojson());
            gardenService.ensureNotIntersectingNoFlyZone(vertices, LocalDate.ofInstant(now, GardenService.VN_ZONE));

            boolean declaredTerrain = field.isDifficultTerrain();
            field.approve(admin, request.confirmedDifficultTerrain(), now);
            fields.save(field);

            recordAudit(admin, "GARDEN_APPROVED", "GARDEN", field.getId(),
                    oldStatus, GardenReviewStatus.APPROVED.name(), request.reason(), ipAddress, now);
            if (field.isDifficultTerrain() == declaredTerrain) {
                notifyOwner(field.getFarm().getFarmer(), "GARDEN_APPROVED",
                        "Thửa ruộng đã được duyệt online",
                        "Vườn \"" + field.getName() + "\" đã được duyệt và sẵn sàng tạo hợp đồng dịch vụ bay.",
                        field.getId(), now);
            } else {
                notifyOwner(field.getFarm().getFarmer(), GardenService.terrainCorrectedType(field.isDifficultTerrain()),
                        "Vườn đã duyệt, địa hình được sửa lại",
                        terrainCorrectedText(field),
                        field.getId(), now);
            }
        } else {
            String reason = request.reason() == null ? "" : request.reason().strip();
            if (reason.isEmpty()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "REJECTION_REASON_REQUIRED",
                        "Bắt buộc nhập lý do khi từ chối hồ sơ vườn."
                );
            }
            field.reject(admin, reason, now);
            fields.save(field);

            recordAudit(admin, "GARDEN_REJECTED", "GARDEN", field.getId(),
                    oldStatus, GardenReviewStatus.REJECTED.name(), reason, ipAddress, now);
            notifyOwner(field.getFarm().getFarmer(), "GARDEN_REJECTED",
                    "Hồ sơ vườn cần bổ sung",
                    "Vườn \"" + field.getName() + "\" bị từ chối: " + reason,
                    field.getId(), now);
        }

        return gardenService.toGardenResponse(field);
    }

    @Transactional(readOnly = true)
    public List<GardenDtos.NoFlyZoneResponse> listNoFlyZones() {
        return noFlyZones.findByDeletedAtIsNullOrderByCreatedAtDesc().stream()
                .map(GardenService::toNoFlyZoneResponse)
                .toList();
    }

    @Transactional
    public GardenDtos.NoFlyZoneResponse createNoFlyZone(Actor adminActor,
                                                        GardenDtos.SaveNoFlyZoneRequest request,
                                                        String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        validateNoFlyZoneDates(request.validFrom(), request.validTo());
        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.geometryGeoJson());

        Instant now = clock.instant();
        NoFlyZone zone = new NoFlyZone(
                request.name().strip(),
                trimToNull(request.description()),
                metrics.normalizedGeoJson(),
                request.validFrom(),
                request.validTo(),
                admin,
                now
        );
        noFlyZones.save(zone);

        recordAudit(admin, "NO_FLY_ZONE_CREATED", "NO_FLY_ZONE", zone.getId(),
                "NONE", "ACTIVE", zone.getName(), ipAddress, now);
        return GardenService.toNoFlyZoneResponse(zone);
    }

    @Transactional
    public GardenDtos.NoFlyZoneResponse updateNoFlyZone(Actor adminActor,
                                                        UUID zoneId,
                                                        GardenDtos.SaveNoFlyZoneRequest request,
                                                        String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        NoFlyZone zone = noFlyZones.findByIdAndDeletedAtIsNull(Objects.requireNonNull(zoneId))
                .orElseThrow(AdminGardenService::noFlyZoneNotFound);
        validateNoFlyZoneDates(request.validFrom(), request.validTo());
        GeoPolygonMath.PolygonMetrics metrics = GeoPolygonMath.parseAndMeasure(json, request.geometryGeoJson());

        Instant now = clock.instant();
        String oldState = zone.isActive() ? "ACTIVE" : "INACTIVE";
        zone.update(
                request.name().strip(),
                trimToNull(request.description()),
                metrics.normalizedGeoJson(),
                request.validFrom(),
                request.validTo(),
                request.active(),
                now
        );
        noFlyZones.save(zone);

        recordAudit(admin, "NO_FLY_ZONE_UPDATED", "NO_FLY_ZONE", zone.getId(),
                oldState, zone.isActive() ? "ACTIVE" : "INACTIVE", zone.getName(), ipAddress, now);
        return GardenService.toNoFlyZoneResponse(zone);
    }

    @Transactional
    public void deleteNoFlyZone(Actor adminActor, UUID zoneId, String ipAddress) {
        User admin = users.findById(Objects.requireNonNull(adminActor.userId())).orElseThrow(UserService::notFound);
        NoFlyZone zone = noFlyZones.findByIdAndDeletedAtIsNull(Objects.requireNonNull(zoneId))
                .orElseThrow(AdminGardenService::noFlyZoneNotFound);
        Instant now = clock.instant();
        String oldState = zone.isActive() ? "ACTIVE" : "INACTIVE";
        zone.softDelete(now);
        noFlyZones.save(zone);

        recordAudit(admin, "NO_FLY_ZONE_DELETED", "NO_FLY_ZONE", zone.getId(),
                oldState, "DELETED", zone.getName(), ipAddress, now);
    }

    private String terrainCorrectedText(Field field) {
        String text = "Vườn \"" + field.getName() + "\" đã được duyệt. Quản lý đã sửa địa hình thành ";
        if (!field.isDifficultTerrain()) {
            return text + "bình thường, phí bay không cộng phụ phí địa hình khó.";
        }
        String percent = config.getDecimal("TERRAIN_SURCHARGE_RATE").movePointRight(2)
                .stripTrailingZeros().toPlainString().replace('.', ',');
        return text + "khó, phí bay cộng thêm " + percent + "%.";
    }

    private void recordAudit(User admin, String action, String entityType, UUID entityId,
                             String oldState, String newState, String reason, String ipAddress, Instant now) {
        auditLogs.save(new AuditLog(
                admin,
                ActorType.ADMIN,
                action,
                entityType,
                entityId,
                toJson(Map.of("status", oldState)),
                toJson(Map.of("status", newState)),
                trimToNull(reason),
                ipAddress,
                now
        ));
    }

    private void notifyOwner(User owner, String type, String title, String body, UUID gardenId, Instant now) {
        notifications.save(new Notification(
                owner, type, title, body, "GARDEN", gardenId, PushStatus.QUEUED, now
        ));
    }

    private String toJson(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            return "{}";
        }
    }

    private static void validateNoFlyZoneDates(LocalDate from, LocalDate to) {
        if (from != null && to != null && to.isBefore(from)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_NO_FLY_ZONE_DATES",
                    "Ngày kết thúc hiệu lực vùng cấm bay không được nhỏ hơn ngày bắt đầu."
            );
        }
    }

    private static String trimToNull(String raw) {
        if (raw == null) return null;
        String trimmed = raw.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static ApiException noFlyZoneNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NO_FLY_ZONE_NOT_FOUND", "Không tìm thấy vùng cấm bay.");
    }
}
