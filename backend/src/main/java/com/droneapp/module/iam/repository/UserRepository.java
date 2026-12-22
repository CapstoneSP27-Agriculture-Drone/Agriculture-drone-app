package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> lockById(UUID id);

    Optional<User> findByPhoneAndDeletedAtIsNull(String phone);

    Optional<User> findByEmailIgnoreCaseAndDeletedAtIsNull(String email);

    boolean existsByRole(Role role);

    boolean existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusNot(
            String kycIdNumber, UUID excludeUserId, KycStatus excludedStatus);

    Page<User> findAllByOrderByCreatedAtDescIdAsc(Pageable pageable);

    Page<User> findByKycStatusAndDeletedAtIsNullOrderByUpdatedAtDesc(KycStatus kycStatus, Pageable pageable);
}
