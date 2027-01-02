package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.RegistrationFaceCheck;
import com.droneapp.module.iam.enums.Role;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RegistrationFaceCheckRepository extends JpaRepository<RegistrationFaceCheck, UUID> {
    Optional<RegistrationFaceCheck> findByRoleAndIdNumberHash(Role role, String idNumberHash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from RegistrationFaceCheck c where c.role = :role and c.idNumberHash = :idNumberHash")
    Optional<RegistrationFaceCheck> lockByRoleAndIdNumberHash(@Param("role") Role role,
                                                              @Param("idNumberHash") String idNumberHash);

    /** Two first requests for the same CCCD may arrive together, so the insert must not fail. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            INSERT INTO registration_face_checks (id, role, id_number_hash, status, attempts, expires_at)
            VALUES (:id, :role, :idNumberHash, 'RETRY', 0, CAST(:expiresAt AS TIMESTAMPTZ))
            ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("id") UUID id,
                       @Param("role") String role,
                       @Param("idNumberHash") String idNumberHash,
                       @Param("expiresAt") Instant expiresAt);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from RegistrationFaceCheck c where c.expiresAt <= :now")
    int deleteExpired(@Param("now") Instant now);
}
