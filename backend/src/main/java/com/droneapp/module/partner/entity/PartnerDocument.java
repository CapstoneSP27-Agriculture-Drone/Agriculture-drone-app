package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "partner_documents")
public class PartnerDocument {
    @Id
    private UUID id;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Enumerated(EnumType.STRING)
    @Column(name = "document_type", nullable = false, length = 30)
    private PartnerDocumentType documentType;
    @Column(name = "document_no", length = 50)
    private String documentNo;
    @Column(name = "storage_key", nullable = false, columnDefinition = "TEXT")
    private String storageKey;
    @Column(name = "expires_at")
    private LocalDate expiresAt;
    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 10)
    private VerificationStatus reviewStatus = VerificationStatus.PENDING;
    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;
    @Column(name = "reviewed_by")
    private UUID reviewedBy;
    @Column(name = "reviewed_at")
    private Instant reviewedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected PartnerDocument() { }

    public PartnerDocument(UUID partnerId, PartnerDocumentType documentType, String documentNo, String storageKey,
                           LocalDate expiresAt, Instant now) {
        this.id = UUID.randomUUID();
        this.partnerId = partnerId;
        this.documentType = documentType;
        this.documentNo = documentNo;
        this.storageKey = storageKey;
        this.expiresAt = expiresAt;
        this.reviewStatus = VerificationStatus.PENDING;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPartnerId() { return partnerId; }
    public PartnerDocumentType getDocumentType() { return documentType; }
    public String getDocumentNo() { return documentNo; }
    public String getStorageKey() { return storageKey; }
    public LocalDate getExpiresAt() { return expiresAt; }
    public VerificationStatus getReviewStatus() { return reviewStatus; }
    public String getReviewNote() { return reviewNote; }
    public UUID getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
}
