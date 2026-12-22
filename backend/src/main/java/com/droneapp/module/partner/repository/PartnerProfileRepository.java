package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface PartnerProfileRepository extends JpaRepository<PartnerProfile, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PartnerProfile p where p.userId = :id")
    Optional<PartnerProfile> lockById(UUID id);

    Page<PartnerProfile> findByDeletedAtIsNullOrderByCreatedAtDesc(Pageable pageable);

    Page<PartnerProfile> findByVerificationStatusAndDeletedAtIsNullOrderByCreatedAtDesc(
            VerificationStatus status, Pageable pageable);
}
