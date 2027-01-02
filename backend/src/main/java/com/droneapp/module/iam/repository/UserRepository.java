package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> lockById(UUID id);

    /** Phone numbers are unique per role only (V11), so a phone alone does not identify one account. */
    Optional<User> findByPhoneAndRoleAndDeletedAtIsNull(String phone, Role role);

    boolean existsByPhoneAndRoleAndDeletedAtIsNull(String phone, Role role);

    boolean existsByPhoneAndRoleAndIdNotAndDeletedAtIsNull(String phone, Role role, UUID excludeUserId);

    Optional<User> findByEmailIgnoreCaseAndDeletedAtIsNull(String email);

    boolean existsByIdAndDeletedAtIsNull(UUID id);

    boolean existsByRole(Role role);

    boolean existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusNot(
            String kycIdNumber, UUID excludeUserId, KycStatus excludedStatus);

    boolean existsByKycIdNumberIgnoreCaseAndIdNotAndDeletedAtIsNullAndKycStatusIn(
            String kycIdNumber, UUID excludeUserId, Collection<KycStatus> statuses);

    boolean existsByKycIdNumberIgnoreCaseAndRoleAndIdNotAndDeletedAtIsNullAndKycStatusIn(
            String kycIdNumber, Role role, UUID excludeUserId, Collection<KycStatus> statuses);

    boolean existsByKycIdNumberIgnoreCaseAndRoleAndDeletedAtIsNullAndKycStatusIn(
            String kycIdNumber, Role role, Collection<KycStatus> statuses);

    Page<User> findAllByOrderByCreatedAtDescIdAsc(Pageable pageable);

    Page<User> findByKycStatusAndDeletedAtIsNullOrderByUpdatedAtDesc(KycStatus kycStatus, Pageable pageable);

    /**
     * Idempotent first-login provisioning using PostgreSQL ON CONFLICT DO NOTHING.
     * Avoids throwing DataIntegrityViolationException inside an active transaction when
     * concurrent requests arrive for the same new Supabase user.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            INSERT INTO app_users (
                id, full_name, phone, email, role, status,
                kyc_status, kyc_note, kyc_reviewed_by, kyc_reviewed_at,
                last_login_at, created_at, updated_at, version
            ) VALUES (
                :id,
                CAST(:fullName AS VARCHAR(100)),
                CAST(:phone AS VARCHAR(20)),
                CAST(:email AS VARCHAR(254)),
                :role,
                'ACTIVE',
                :kycStatus,
                CAST(:kycNote AS TEXT),
                CAST(:kycReviewedBy AS UUID),
                CAST(:kycReviewedAt AS TIMESTAMPTZ),
                CAST(:now AS TIMESTAMPTZ),
                CAST(:now AS TIMESTAMPTZ),
                CAST(:now AS TIMESTAMPTZ),
                0
            )
            ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("id") UUID id,
                       @Param("fullName") String fullName,
                       @Param("phone") String phone,
                       @Param("email") String email,
                       @Param("role") String role,
                       @Param("kycStatus") String kycStatus,
                       @Param("kycNote") String kycNote,
                       @Param("kycReviewedBy") UUID kycReviewedBy,
                       @Param("kycReviewedAt") Instant kycReviewedAt,
                       @Param("now") Instant now);
}
