package com.droneapp.module.payment.repository;

import com.droneapp.module.payment.entity.Contract;
import com.droneapp.module.payment.enums.ContractStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ContractRepository extends JpaRepository<Contract, UUID> {
    @Query("""
            select c from Contract c
            where c.order.id = :orderId
              and c.status not in (
                  com.droneapp.module.payment.enums.ContractStatus.VOIDED,
                  com.droneapp.module.payment.enums.ContractStatus.EXPIRED
              )
            order by c.createdAt desc
            """)
    List<Contract> findActiveByOrderId(@Param("orderId") UUID orderId);

    default Optional<Contract> findCurrentActiveByOrderId(UUID orderId) {
        return findActiveByOrderId(orderId).stream().findFirst();
    }

    Optional<Contract> findFirstByOrderIdAndStatusOrderByCreatedAtDesc(UUID orderId, ContractStatus status);
}
