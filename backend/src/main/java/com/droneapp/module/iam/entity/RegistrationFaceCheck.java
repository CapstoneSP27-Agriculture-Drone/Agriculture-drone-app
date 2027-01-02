package com.droneapp.module.iam.entity;

import com.droneapp.module.iam.enums.FaceCheckStatus;
import com.droneapp.module.iam.enums.Role;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Phiên bản 0.1 (31/12/2026). One row per CCCD and role while someone is signing up.
 * The image hashes tie a result to the exact photos that were compared.
 */
@Entity
@Table(name = "registration_face_checks")
public class RegistrationFaceCheck {
    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Role role;

    @Column(name = "id_number_hash", nullable = false, length = 64)
    private String idNumberHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private FaceCheckStatus status;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "front_hash", length = 64)
    private String frontHash;

    @Column(name = "selfie_hash", length = 64)
    private String selfieHash;

    @Column(name = "ocr_full_name", length = 200)
    private String ocrFullName;

    @Column(name = "ocr_date_of_birth")
    private LocalDate ocrDateOfBirth;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    protected RegistrationFaceCheck() { }

    public RegistrationFaceCheck(UUID id, Role role, String idNumberHash, Instant expiresAt) {
        this.id = id;
        this.role = role;
        this.idNumberHash = idNumberHash;
        this.status = FaceCheckStatus.RETRY;
        this.expiresAt = expiresAt;
    }

    /** Takes one attempt before the AI call, so parallel requests cannot get extra tries. */
    public void startAttempt(String frontHash, String selfieHash, String ocrFullName, LocalDate ocrDateOfBirth) {
        this.attempts++;
        this.status = FaceCheckStatus.RETRY;
        recordPhotos(frontHash, selfieHash, ocrFullName, ocrDateOfBirth);
    }

    public void recordPhotos(String frontHash, String selfieHash, String ocrFullName, LocalDate ocrDateOfBirth) {
        this.frontHash = frontHash;
        this.selfieHash = selfieHash;
        this.ocrFullName = ocrFullName;
        this.ocrDateOfBirth = ocrDateOfBirth;
    }

    /** The AI service failed, not the person: give the attempt back and allow the same selfie again. */
    public void refundAttempt() {
        this.attempts = Math.max(0, attempts - 1);
        this.selfieHash = null;
    }

    public void pass(String note, Instant expiresAt) {
        this.status = FaceCheckStatus.PASSED;
        this.attempts = 0;
        this.note = note;
        this.expiresAt = expiresAt;
    }

    public void fail(String note) {
        this.status = FaceCheckStatus.RETRY;
        this.note = note;
    }

    public void sendToManualReview(Instant expiresAt) {
        this.status = FaceCheckStatus.MANUAL_REVIEW;
        this.expiresAt = expiresAt;
    }

    public UUID getId() { return id; }
    public Role getRole() { return role; }
    public String getIdNumberHash() { return idNumberHash; }
    public FaceCheckStatus getStatus() { return status; }
    public int getAttempts() { return attempts; }
    public String getFrontHash() { return frontHash; }
    public String getSelfieHash() { return selfieHash; }
    public String getOcrFullName() { return ocrFullName; }
    public LocalDate getOcrDateOfBirth() { return ocrDateOfBirth; }
    public String getNote() { return note; }
    public Instant getExpiresAt() { return expiresAt; }
}
