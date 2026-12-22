package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PartnerDocumentRepository extends JpaRepository<PartnerDocument, UUID> {
    List<PartnerDocument> findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID partnerId);

    Optional<PartnerDocument> findFirstByPartnerUserIdAndDocumentTypeAndDeletedAtIsNullOrderByCreatedAtDesc(
            UUID partnerId, PartnerDocumentType documentType);

    boolean existsByDocumentTypeAndDocumentNoIgnoreCaseAndPartnerUserIdNotAndDeletedAtIsNullAndReviewStatusNot(
            PartnerDocumentType documentType, String documentNo, UUID partnerId, DocumentReviewStatus excludedStatus);

    @Query("""
            select d from PartnerDocument d join fetch d.partner p join fetch p.user
            where d.deletedAt is null
              and d.documentType = com.droneapp.module.partner.enums.PartnerDocumentType.UAV_PILOT_LICENSE
              and d.expiryDate is not null
              and d.expiryDate < :today
              and d.reviewStatus <> com.droneapp.module.partner.enums.DocumentReviewStatus.EXPIRED
              and d.reviewStatus <> com.droneapp.module.partner.enums.DocumentReviewStatus.REJECTED
            """)
    List<PartnerDocument> findExpiredPilotLicenses(LocalDate today);

    @Query("""
            select d from PartnerDocument d join fetch d.partner p join fetch p.user
            where d.deletedAt is null
              and d.documentType = com.droneapp.module.partner.enums.PartnerDocumentType.UAV_PILOT_LICENSE
              and d.expiryDate is not null
              and d.expiryDate >= :today
              and d.expiryDate <= :warnUntil
              and d.expiryNotifiedAt is null
              and d.reviewStatus <> com.droneapp.module.partner.enums.DocumentReviewStatus.REJECTED
            """)
    List<PartnerDocument> findExpiringPilotLicenses(LocalDate today, LocalDate warnUntil);
}
