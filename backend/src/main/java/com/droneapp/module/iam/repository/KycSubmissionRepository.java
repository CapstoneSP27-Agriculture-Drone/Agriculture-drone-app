package com.droneapp.module.iam.repository;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

/** Read-only queries for the admin KYC review queue. Sorting comes from the {@link Pageable}. */
public interface KycSubmissionRepository extends Repository<User, UUID> {

    @Query("select u from User u where u.kycStatus = :status and u.deletedAt is null")
    Page<User> findByStatus(@Param("status") KycStatus status, Pageable pageable);

    /** Patterns are LIKE patterns escaped with '!'. An empty pattern matches no phone, email or ID number. */
    @Query("""
            select u from User u
             where u.kycStatus = :status and u.deletedAt is null
               and (lower(u.email) like :textPattern escape '!'
                 or u.phone like :digitsPattern escape '!'
                 or u.phone like :altPhonePattern escape '!'
                 or u.kycIdNumber like :digitsPattern escape '!')
            """)
    Page<User> search(@Param("status") KycStatus status,
                      @Param("textPattern") String textPattern,
                      @Param("digitsPattern") String digitsPattern,
                      @Param("altPhonePattern") String altPhonePattern,
                      Pageable pageable);
}
