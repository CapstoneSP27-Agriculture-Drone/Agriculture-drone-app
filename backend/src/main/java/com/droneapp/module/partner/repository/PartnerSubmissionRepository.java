// Phiên bản 0.1 (31/12/2026): hàng chờ có cả giấy phép mới.
package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.PartnerProfile;
import com.droneapp.module.partner.enums.VerificationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Read-only queries for the admin partner review queue. Patterns are LIKE patterns escaped with '!'. */
public interface PartnerSubmissionRepository extends Repository<PartnerProfile, UUID> {
    String MATCHES = """
             and p.deletedAt is null and p.user.deletedAt is null
             and (lower(p.displayName) like :text escape '!'
               or lower(p.user.email) like :text escape '!'
               or replace(p.contactPhone, ' ', '') like :digits escape '!'
               or replace(p.contactPhone, ' ', '') like :altPhone escape '!'
               or p.user.phone like :digits escape '!'
               or p.user.phone like :altPhone escape '!'
               or exists (select 1 from PartnerDocument doc
                           where doc.partner = p and doc.deletedAt is null
                             and lower(doc.documentNo) like :text escape '!'))
            """;

    /** Work waiting for an admin: a pending profile, or an approved partner with a pending drone or paper. */
    @EntityGraph(attributePaths = "user")
    @Query("""
            select p from PartnerProfile p
             where (p.verificationStatus = com.droneapp.module.partner.enums.VerificationStatus.PENDING
                or (p.verificationStatus = com.droneapp.module.partner.enums.VerificationStatus.APPROVED
                    and (exists (select 1 from Drone d
                                  where d.partner = p and d.deletedAt is null
                                    and d.reviewStatus = com.droneapp.module.partner.enums.VerificationStatus.PENDING)
                      or exists (select 1 from PartnerDocument paper
                                  where paper.partner = p and paper.deletedAt is null
                                    and paper.documentType in (
                                        com.droneapp.module.partner.enums.PartnerDocumentType.UAV_PILOT_LICENSE,
                                        com.droneapp.module.partner.enums.PartnerDocumentType.OTHER)
                                    and paper.reviewStatus = com.droneapp.module.partner.enums.DocumentReviewStatus.PENDING))))
            """ + MATCHES)
    Page<PartnerProfile> findAwaitingReview(@Param("text") String text, @Param("digits") String digits,
                                            @Param("altPhone") String altPhone, Pageable pageable);

    @EntityGraph(attributePaths = "user")
    @Query("select p from PartnerProfile p where p.verificationStatus = :status" + MATCHES)
    Page<PartnerProfile> findByStatus(@Param("status") VerificationStatus status,
                                      @Param("text") String text, @Param("digits") String digits,
                                      @Param("altPhone") String altPhone, Pageable pageable);

    @Query("""
            select d.partner.userId as partnerId, count(d) as total,
                   sum(case when d.reviewStatus = com.droneapp.module.partner.enums.VerificationStatus.PENDING
                            then 1 else 0 end) as pending
              from Drone d
             where d.deletedAt is null and d.partner.userId in :partnerIds
             group by d.partner.userId
            """)
    List<DroneCount> countDrones(@Param("partnerIds") Collection<UUID> partnerIds);

    /** Partners with a license or flight permit waiting for an admin. */
    @Query("""
            select distinct paper.partner.userId from PartnerDocument paper
             where paper.deletedAt is null and paper.partner.userId in :partnerIds
               and paper.documentType in (
                   com.droneapp.module.partner.enums.PartnerDocumentType.UAV_PILOT_LICENSE,
                   com.droneapp.module.partner.enums.PartnerDocumentType.OTHER)
               and paper.reviewStatus = com.droneapp.module.partner.enums.DocumentReviewStatus.PENDING
            """)
    Set<UUID> findPartnersWithPendingPapers(@Param("partnerIds") Collection<UUID> partnerIds);

    interface DroneCount {
        UUID getPartnerId();
        long getTotal();
        long getPending();
    }
}
