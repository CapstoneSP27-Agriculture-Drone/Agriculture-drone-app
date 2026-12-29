package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.enums.DroneStatus;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DroneRepository extends JpaRepository<Drone, UUID> {
    List<Drone> findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(UUID partnerId);

    Optional<Drone> findByIdAndPartnerUserIdAndDeletedAtIsNull(UUID id, UUID partnerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from Drone d join fetch d.partner p join fetch p.user where d.id = :id and d.deletedAt is null")
    Optional<Drone> lockById(UUID id);

    boolean existsBySerialNumberIgnoreCaseAndDeletedAtIsNull(String serialNumber);

    boolean existsBySerialNumberIgnoreCaseAndIdNotAndDeletedAtIsNull(String serialNumber, UUID excludeId);

    boolean existsByRegistrationNoIgnoreCaseAndDeletedAtIsNull(String registrationNo);

    boolean existsByRegistrationNoIgnoreCaseAndIdNotAndDeletedAtIsNull(String registrationNo, UUID excludeId);

    long countByPartnerUserIdAndReviewStatusAndStatusAndDeletedAtIsNull(
            UUID partnerId, VerificationStatus reviewStatus, DroneStatus status);

    @Query("""
            select d from Drone d
            where d.partner.userId = :partnerId
              and d.deletedAt is null
              and d.reviewStatus = com.droneapp.module.partner.enums.VerificationStatus.APPROVED
              and d.status = com.droneapp.module.partner.enums.DroneStatus.ACTIVE
            order by d.productivityHaPerHour desc nulls last
            """)
    List<Drone> findApprovedActiveDronesByPartnerUserId(UUID partnerId);

    @Query("""
            select d from Drone d join fetch d.partner p join fetch p.user
            where d.deletedAt is null
              and d.registrationExpiryDate is not null
              and d.registrationExpiryDate < :today
              and d.status = com.droneapp.module.partner.enums.DroneStatus.ACTIVE
            """)
    List<Drone> findExpiredActiveDrones(LocalDate today);

    @Query("""
            select d from Drone d join fetch d.partner p join fetch p.user
            where d.deletedAt is null
              and d.registrationExpiryDate is not null
              and d.registrationExpiryDate >= :today
              and d.registrationExpiryDate <= :warnUntil
              and d.registrationExpiryNotifiedAt is null
              and d.status = com.droneapp.module.partner.enums.DroneStatus.ACTIVE
            """)
    List<Drone> findExpiringActiveDrones(LocalDate today, LocalDate warnUntil);
}
