package com.droneapp.module.payment.repository;

import com.droneapp.module.payment.entity.PartnerEarning;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PartnerEarningRepository extends JpaRepository<PartnerEarning, UUID> {
    List<PartnerEarning> findByOrderId(UUID orderId);

    List<PartnerEarning> findByPartnerUserIdOrderByCreatedAtDesc(UUID partnerId);
}
