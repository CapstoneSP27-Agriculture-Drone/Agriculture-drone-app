package com.droneapp.module.wallet.repository;

import com.droneapp.module.wallet.entity.WithdrawalRequest;
import com.droneapp.module.wallet.enums.WithdrawalStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WithdrawalRequestRepository extends JpaRepository<WithdrawalRequest, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WithdrawalRequest w join fetch w.user where w.id = :id")
    Optional<WithdrawalRequest> lockById(@Param("id") UUID id);

    @Query("select w from WithdrawalRequest w join fetch w.user left join fetch w.reviewedBy where w.user.id = :userId order by w.createdAt desc")
    List<WithdrawalRequest> findByUserIdOrderByCreatedAtDesc(@Param("userId") UUID userId);

    @Query("select w from WithdrawalRequest w join fetch w.user left join fetch w.reviewedBy order by w.createdAt desc")
    List<WithdrawalRequest> findAllWithUserOrderByCreatedAtDesc();

    @Query("select w from WithdrawalRequest w join fetch w.user left join fetch w.reviewedBy where w.status = :status order by w.createdAt desc")
    List<WithdrawalRequest> findByStatusWithUserOrderByCreatedAtDesc(@Param("status") WithdrawalStatus status);
}
