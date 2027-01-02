package com.droneapp.module.farm.repository;

import com.droneapp.module.farm.entity.Field;
import com.droneapp.module.farm.enums.GardenReviewStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FieldRepository extends JpaRepository<Field, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT f FROM Field f JOIN FETCH f.farm fm JOIN FETCH fm.farmer WHERE f.id = :id AND f.deletedAt IS NULL")
    Optional<Field> lockById(@Param("id") UUID id);

    interface OverlappingGarden {
        String getName();

        UUID getFarmerId();
    }

    /**
     * Vườn đang chờ duyệt hoặc đã duyệt bị ranh mới đè lên. Phần đè nhỏ hơn toleranceRatio diện tích của
     * vườn nhỏ hơn được bỏ qua, vì hai vườn liền kề chấm tay trên ảnh vệ tinh khó trùng khít bờ.
     */
    @Query(nativeQuery = true, value = """
            SELECT f.name AS name, fm.farmer_id AS "farmerId"
            FROM fields f
            JOIN farms fm ON fm.id = f.farm_id
            CROSS JOIN (SELECT ST_MakeValid(fn_geojson_to_geom(CAST(:polygonGeoJson AS jsonb))) AS geom) d
            WHERE f.deleted_at IS NULL
              AND f.review_status IN ('PENDING_REVIEW', 'APPROVED')
              AND f.id <> :excludedId
              AND ST_Intersects(f.boundary, d.geom)
              AND ST_Area(CAST(ST_Intersection(f.boundary, d.geom) AS geography))
                  > :toleranceRatio * LEAST(f.area_m2, ST_Area(CAST(d.geom AS geography)))
            ORDER BY f.created_at
            """)
    List<OverlappingGarden> findOverlapping(@Param("polygonGeoJson") String polygonGeoJson,
                                            @Param("excludedId") UUID excludedId,
                                            @Param("toleranceRatio") double toleranceRatio);

    /** Vườn có đơn chưa kết thúc. Trạng thái đơn không nằm trong danh sách này, kể cả đang tranh chấp, đều là còn đơn. */
    @Query(nativeQuery = true, value = """
            SELECT EXISTS (
                SELECT 1 FROM service_orders o
                WHERE o.status NOT IN ('COMPLETED', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED')
                  AND (o.field_id = :fieldId
                       OR EXISTS (SELECT 1 FROM order_tasks t WHERE t.order_id = o.id AND t.field_id = :fieldId)))
            """)
    boolean hasOpenOrder(@Param("fieldId") UUID fieldId);

    @Query("SELECT f FROM Field f JOIN FETCH f.farm fm WHERE fm.farmer.id = :farmerId AND f.deletedAt IS NULL ORDER BY f.updatedAt DESC")
    List<Field> findAllByFarmerId(@Param("farmerId") UUID farmerId);

    @Query("SELECT f FROM Field f JOIN FETCH f.farm fm WHERE fm.farmer.id = :farmerId AND f.reviewStatus = :status AND f.deletedAt IS NULL ORDER BY f.updatedAt DESC")
    List<Field> findAllByFarmerIdAndStatus(@Param("farmerId") UUID farmerId,
                                           @Param("status") GardenReviewStatus status);

    @Query(
            value = "SELECT f FROM Field f JOIN FETCH f.farm fm JOIN FETCH fm.farmer WHERE f.deletedAt IS NULL ORDER BY f.updatedAt DESC",
            countQuery = "SELECT COUNT(f) FROM Field f WHERE f.deletedAt IS NULL"
    )
    Page<Field> findAllActiveOrderByUpdatedAtDesc(Pageable pageable);

    @Query(
            value = "SELECT f FROM Field f JOIN FETCH f.farm fm JOIN FETCH fm.farmer WHERE f.reviewStatus = :status AND f.deletedAt IS NULL ORDER BY f.updatedAt DESC",
            countQuery = "SELECT COUNT(f) FROM Field f WHERE f.reviewStatus = :status AND f.deletedAt IS NULL"
    )
    Page<Field> findByReviewStatusOrderByUpdatedAtDesc(@Param("status") GardenReviewStatus status, Pageable pageable);
}
