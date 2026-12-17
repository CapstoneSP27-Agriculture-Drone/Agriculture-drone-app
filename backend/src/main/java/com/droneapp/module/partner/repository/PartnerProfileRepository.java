package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.PartnerProfile;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface PartnerProfileRepository extends JpaRepository<PartnerProfile, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PartnerProfile p where p.userId = :id")
    Optional<PartnerProfile> lockById(UUID id);
}
