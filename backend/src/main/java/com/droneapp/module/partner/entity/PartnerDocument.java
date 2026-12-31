// Phiên bản 0.1 (31/12/2026): thay giấy cũ khi giấy mới được duyệt.
package com.droneapp.module.partner.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.LicenseClass;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "partner_documents")
public class PartnerDocument {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pilot_user_id")
    private User pilotUser;

    @Enumerated(EnumType.STRING)
    @Column(name = "document_type", nullable = false, length = 30)
    private PartnerDocumentType documentType;

    @Column(name = "document_no", length = 60)
    private String documentNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "license_class", length = 30)
    private LicenseClass licenseClass;

    @Column(name = "issuing_authority", length = 150)
    private String issuingAuthority;

    @Column(name = "issued_date")
    private LocalDate issuedDate;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;

    @Column(name = "expiry_notified_at")
    private Instant expiryNotifiedAt;

    @Column(name = "storage_key", nullable = false, columnDefinition = "TEXT")
    private String storageKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 10)
    private DocumentReviewStatus reviewStatus = DocumentReviewStatus.PENDING;

    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected PartnerDocument() { }

    public PartnerDocument(PartnerProfile partner, User pilotUser, PartnerDocumentType documentType,
                           String documentNo, LicenseClass licenseClass, String issuingAuthority,
                           LocalDate issuedDate, LocalDate expiryDate, String storageKey, Instant now) {
        this.id = UUID.randomUUID();
        this.partner = partner;
        this.pilotUser = pilotUser;
        this.documentType = documentType;
        this.documentNo = normalize(documentNo);
        this.licenseClass = licenseClass;
        this.issuingAuthority = normalize(issuingAuthority);
        this.issuedDate = issuedDate;
        this.expiryDate = expiryDate;
        this.storageKey = storageKey.strip();
        this.reviewStatus = DocumentReviewStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void resubmit(String documentNo, LicenseClass licenseClass, String issuingAuthority,
                         LocalDate issuedDate, LocalDate expiryDate, String storageKey, Instant now) {
        this.documentNo = normalize(documentNo);
        this.licenseClass = licenseClass;
        this.issuingAuthority = normalize(issuingAuthority);
        this.issuedDate = issuedDate;
        this.expiryDate = expiryDate;
        this.storageKey = storageKey.strip();
        this.reviewStatus = DocumentReviewStatus.PENDING;
        this.reviewNote = null;
        this.reviewedBy = null;
        this.reviewedAt = null;
        this.expiryNotifiedAt = null;
        this.updatedAt = now;
    }

    public boolean hasSameContent(String documentNo, LicenseClass licenseClass, String issuingAuthority,
                                  LocalDate issuedDate, LocalDate expiryDate, String storageKey) {
        return Objects.equals(this.documentNo, normalize(documentNo))
                && this.licenseClass == licenseClass
                && Objects.equals(this.issuingAuthority, normalize(issuingAuthority))
                && Objects.equals(this.issuedDate, issuedDate)
                && Objects.equals(this.expiryDate, expiryDate)
                && Objects.equals(this.storageKey, normalize(storageKey));
    }

    /** Replaced by a newer approved copy, or withdrawn by the pilot. The row stays for history. */
    public void retire(Instant now) {
        this.deletedAt = now;
        this.updatedAt = now;
    }

    public void approve(User admin, String note, Instant now) {
        this.reviewStatus = DocumentReviewStatus.APPROVED;
        this.reviewNote = normalize(note);
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void reject(User admin, String reason, Instant now) {
        this.reviewStatus = DocumentReviewStatus.REJECTED;
        this.reviewNote = normalize(reason);
        this.reviewedBy = admin;
        this.reviewedAt = now;
        this.updatedAt = now;
    }

    public void markExpiryNotified(Instant now) {
        this.expiryNotifiedAt = now;
        this.updatedAt = now;
    }

    public void markExpired(Instant now) {
        this.reviewStatus = DocumentReviewStatus.EXPIRED;
        this.updatedAt = now;
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    public UUID getId() { return id; }
    public PartnerProfile getPartner() { return partner; }
    public User getPilotUser() { return pilotUser; }
    public PartnerDocumentType getDocumentType() { return documentType; }
    public String getDocumentNo() { return documentNo; }
    public LicenseClass getLicenseClass() { return licenseClass; }
    public String getIssuingAuthority() { return issuingAuthority; }
    public LocalDate getIssuedDate() { return issuedDate; }
    public LocalDate getExpiryDate() { return expiryDate; }
    public Instant getExpiryNotifiedAt() { return expiryNotifiedAt; }
    public String getStorageKey() { return storageKey; }
    public DocumentReviewStatus getReviewStatus() { return reviewStatus; }
    public String getReviewNote() { return reviewNote; }
    public User getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
