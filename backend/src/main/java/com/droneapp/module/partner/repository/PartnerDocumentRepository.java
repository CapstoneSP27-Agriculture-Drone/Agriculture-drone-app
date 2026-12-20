package com.droneapp.module.partner.repository;

import com.droneapp.module.partner.entity.PartnerDocument;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PartnerDocumentRepository extends JpaRepository<PartnerDocument, UUID> {
    List<PartnerDocument> findByPartnerUserIdOrderByCreatedAtAsc(UUID partnerId);

    void deleteByPartnerUserId(UUID partnerId);
}
