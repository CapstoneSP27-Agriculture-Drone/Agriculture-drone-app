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
