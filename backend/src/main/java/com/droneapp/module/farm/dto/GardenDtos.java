package com.droneapp.module.farm.dto;

import com.droneapp.module.farm.enums.CropGroup;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import com.droneapp.module.farm.enums.TerrainObstacle;
import com.droneapp.module.partner.enums.ReviewDecision;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class GardenDtos {
    private GardenDtos() { }

    public record SaveGardenRequest(
            @NotBlank @Size(max = 150) String name,
            @NotNull CropGroup cropGroup,
            @NotBlank @Size(max = 120) String cropType,
            @NotNull @DecimalMin("0.001") @DecimalMax("5000.0") BigDecimal declaredAreaHa,
            boolean difficultTerrain,
            /* null: app cũ chưa gửi vật cản, giữ nguyên dữ liệu đang có */
            Set<@NotNull TerrainObstacle> obstacles,
            /* Vật cản khách tự ghi, lưu cùng lúc với obstacles */
            @Size(max = 300) String obstacleNote,
            @Size(max = 100) String province,
            @NotBlank @Size(max = 1000) String addressText,
            @Size(max = 2000) String note,
            @NotBlank @Size(max = 50000) String polygonGeoJson
    ) { }

    /** gardenId chỉ gửi khi vẽ lại ranh của vườn đã có, để không so vườn với chính nó. */
    public record CheckBoundaryRequest(
            UUID gardenId,
            @NotNull @DecimalMin("0.001") @DecimalMax("5000.0") BigDecimal declaredAreaHa,
            @NotBlank @Size(max = 50000) String polygonGeoJson
    ) { }

    /** rate 0.10 nghĩa là cộng thêm 10% phí bay. */
    public record TerrainSurchargeResponse(BigDecimal rate) { }

    public record BoundaryIssue(String code, String message) { }

    /** issues khác rỗng nghĩa là phải vẽ lại ranh; lệch diện tích chỉ cảnh báo. */
    public record BoundaryCheckResponse(
            BigDecimal measuredAreaHa,
            int perimeterM,
            BigDecimal areaMismatchRatio,
            boolean areaMismatchFlagged,
            List<BoundaryIssue> issues
    ) { }

    public record AddGardenPhotoRequest(
            @NotBlank @Size(max = 500) String storageKey,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double lat,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double lng,
            Instant takenAt
    ) { }

    public record GardenPhotoResponse(
            UUID id,
            String storageKey,
            double lat,
            double lng,
            Instant takenAt,
            boolean insidePolygon,
            Instant createdAt
    ) { }

    public record GardenResponse(
            UUID id,
            UUID ownerId,
            String ownerName,
            String ownerPhone,
            String code,
            String name,
            CropGroup cropGroup,
            String cropType,
            BigDecimal declaredAreaHa,
            BigDecimal measuredAreaHa,
            int perimeterM,
            BigDecimal areaMismatchRatio,
            boolean areaMismatchFlagged,
            boolean difficultTerrain,
            Set<TerrainObstacle> obstacles,
            String obstacleNote,
            String province,
            String addressText,
            String note,
            String polygonGeoJson,
            Double centroidLat,
            Double centroidLng,
            GardenReviewStatus status,
            String rejectionReason,
            Instant reviewedAt,
            /* Lời báo khách khi quản lý sửa địa hình lúc duyệt; null nếu không sửa hoặc địa hình đã đổi sau đó */
            String terrainNotice,
            /* Vườn đã duyệt đang có đơn chưa kết thúc: chỉ sửa được tên và ghi chú */
            boolean lockedByOrder,
            int validPhotoCount,
            List<GardenPhotoResponse> photos,
            Instant createdAt,
            Instant updatedAt
    ) { }

    public record ReviewGardenRequest(
            @NotNull ReviewDecision decision,
            @Size(max = 1000) String reason,
            Boolean confirmedDifficultTerrain
    ) { }

    public record SaveNoFlyZoneRequest(
            @NotBlank @Size(max = 150) String name,
            @Size(max = 1000) String description,
            @NotBlank @Size(max = 50000) String geometryGeoJson,
            LocalDate validFrom,
            LocalDate validTo,
            Boolean active
    ) { }

    public record NoFlyZoneResponse(
            UUID id,
            String name,
            String description,
            String geometryGeoJson,
            LocalDate validFrom,
            LocalDate validTo,
            boolean active,
            Instant createdAt,
            Instant updatedAt
    ) { }

    public record PageResponse<T>(
            List<T> items,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) { }
}
