package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.PartnerViolation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface PartnerViolationRepository extends JpaRepository<PartnerViolation, UUID> {
    long countByPartnerUserIdAndCreatedAtAfter(UUID partnerId, Instant since);

    List<PartnerViolation> findByPartnerUserIdOrderByCreatedAtDesc(UUID partnerId);
}
