package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.EvidenceType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "execution_evidences")
public class ExecutionEvidence {
    @Id
    private UUID id;
    @Column(name = "order_task_id", nullable = false)
    private UUID orderTaskId;
    @Column(name = "uploaded_by", nullable = false)
    private UUID uploadedBy;
    @Enumerated(EnumType.STRING)
    @Column(name = "evidence_type", nullable = false, length = 20)
    private EvidenceType evidenceType;
    @Column(name = "storage_key", nullable = false, columnDefinition = "TEXT")
    private String storageKey;
    @Column(name = "mime_type", nullable = false, length = 80)
    private String mimeType;
    @Column(name = "file_size_bytes")
    private Long fileSizeBytes;
    @Column(length = 64)
    private String sha256;
    private Double lat;
    private Double lng;
    @Column(name = "captured_at")
    private Instant capturedAt;
    @Column(length = 255)
    private String description;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ExecutionEvidence() { }

    public ExecutionEvidence(UUID orderTaskId, UUID uploadedBy, EvidenceType evidenceType, String storageKey,
                             String mimeType, Long fileSizeBytes, String sha256, Double lat, Double lng,
                             Instant capturedAt, String description, Instant now) {
        this.id = UUID.randomUUID();
        this.orderTaskId = orderTaskId;
        this.uploadedBy = uploadedBy;
        this.evidenceType = evidenceType;
        this.storageKey = storageKey;
        this.mimeType = mimeType;
        this.fileSizeBytes = fileSizeBytes;
        this.sha256 = sha256;
        this.lat = lat;
        this.lng = lng;
        this.capturedAt = capturedAt;
        this.description = description;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getUploadedBy() { return uploadedBy; }
    public EvidenceType getEvidenceType() { return evidenceType; }
    public String getStorageKey() { return storageKey; }
    public String getMimeType() { return mimeType; }
    public Long getFileSizeBytes() { return fileSizeBytes; }
    public String getSha256() { return sha256; }
    public Double getLat() { return lat; }
    public Double getLng() { return lng; }
    public Instant getCapturedAt() { return capturedAt; }
    public String getDescription() { return description; }
    public Instant getCreatedAt() { return createdAt; }
}
