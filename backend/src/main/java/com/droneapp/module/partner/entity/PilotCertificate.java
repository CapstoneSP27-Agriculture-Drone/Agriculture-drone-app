package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.CertificateReviewStatus;
import com.droneapp.module.partner.enums.CertificateType;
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
@Table(name = "pilot_certificates")
public class PilotCertificate {
    @Id
    private UUID id;
    @Column(name = "pilot_user_id", nullable = false)
    private UUID pilotUserId;
    @Enumerated(EnumType.STRING)
    @Column(name = "certificate_type", nullable = false, length = 30)
    private CertificateType certificateType;
    @Column(name = "certificate_no", nullable = false, length = 60)
    private String certificateNo;
    @Column(name = "issuing_authority", length = 150)
    private String issuingAuthority;
    @Column(name = "issued_date", nullable = false)
    private LocalDate issuedDate;
    @Column(name = "expiry_date")
    private LocalDate expiryDate;
    @Column(name = "storage_key", nullable = false, columnDefinition = "TEXT")
    private String storageKey;
    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 10)
    private CertificateReviewStatus reviewStatus = CertificateReviewStatus.PENDING;
    @Column(name = "review_note", columnDefinition = "TEXT")
    private String reviewNote;
    @Column(name = "reviewed_by")
    private UUID reviewedBy;
    @Column(name = "reviewed_at")
    private Instant reviewedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected PilotCertificate() { }

    public PilotCertificate(UUID pilotUserId, CertificateType certificateType, String certificateNo,
                            String issuingAuthority, LocalDate issuedDate, LocalDate expiryDate,
                            String storageKey, Instant now) {
        this.id = UUID.randomUUID();
        this.pilotUserId = pilotUserId;
        this.certificateType = certificateType;
        this.certificateNo = certificateNo;
        this.issuingAuthority = issuingAuthority;
        this.issuedDate = issuedDate;
        this.expiryDate = expiryDate;
        this.storageKey = storageKey;
        this.reviewStatus = CertificateReviewStatus.PENDING;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPilotUserId() { return pilotUserId; }
    public CertificateType getCertificateType() { return certificateType; }
    public String getCertificateNo() { return certificateNo; }
    public String getIssuingAuthority() { return issuingAuthority; }
    public LocalDate getIssuedDate() { return issuedDate; }
    public LocalDate getExpiryDate() { return expiryDate; }
    public String getStorageKey() { return storageKey; }
    public CertificateReviewStatus getReviewStatus() { return reviewStatus; }
    public String getReviewNote() { return reviewNote; }
    public UUID getReviewedBy() { return reviewedBy; }
    public Instant getReviewedAt() { return reviewedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
