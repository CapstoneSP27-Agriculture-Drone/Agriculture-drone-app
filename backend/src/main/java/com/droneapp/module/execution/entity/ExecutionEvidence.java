package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.EvidenceType;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.OrderTask;
import com.droneapp.module.partner.entity.Drone;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "execution_evidences")
public class ExecutionEvidence {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_task_id", nullable = false)
    private OrderTask orderTask;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "uploaded_by", nullable = false)
    private User uploadedBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "drone_id")
    private Drone drone;

    @Enumerated(EnumType.STRING)
    @Column(name = "evidence_type", nullable = false, length = 20)
    private EvidenceType evidenceType;

    @Column(name = "storage_key", columnDefinition = "TEXT")
    private String storageKey;

    @Column(name = "mime_type", length = 80)
    private String mimeType;

    @Column(name = "file_size_bytes")
    private Long fileSizeBytes;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(length = 64, columnDefinition = "CHAR(64)")
    private String sha256;

    private Double lat;

    private Double lng;

    @Column(name = "gps_accuracy_m", precision = 7, scale = 2)
    private BigDecimal gpsAccuracyM;

    @Column(name = "distance_to_field_m", precision = 10, scale = 2)
    private BigDecimal distanceToFieldM;

    @Column(name = "is_within_geofence")
    private Boolean withinGeofence;

    @Column(name = "captured_at", nullable = false)
    private Instant capturedAt;

    @Column(length = 255)
    private String description;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ExecutionEvidence() { }

    public ExecutionEvidence(OrderTask orderTask, User uploadedBy, Drone drone, EvidenceType evidenceType,
                             String storageKey, String mimeType, Double lat, Double lng, Instant capturedAt,
                             String description, Instant now) {
        this.id = UUID.randomUUID();
        this.orderTask = orderTask;
        this.uploadedBy = uploadedBy;
        this.drone = drone;
        this.evidenceType = evidenceType;
        this.storageKey = storageKey;
        this.mimeType = mimeType;
        this.lat = lat;
        this.lng = lng;
        this.capturedAt = capturedAt;
        this.description = description;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public OrderTask getOrderTask() { return orderTask; }
    public User getUploadedBy() { return uploadedBy; }
    public Drone getDrone() { return drone; }
    public EvidenceType getEvidenceType() { return evidenceType; }
    public String getStorageKey() { return storageKey; }
    public String getMimeType() { return mimeType; }
    public Long getFileSizeBytes() { return fileSizeBytes; }
    public String getSha256() { return sha256; }
    public Double getLat() { return lat; }
    public Double getLng() { return lng; }
    public BigDecimal getGpsAccuracyM() { return gpsAccuracyM; }
    public BigDecimal getDistanceToFieldM() { return distanceToFieldM; }
    public Boolean getWithinGeofence() { return withinGeofence; }
    public Instant getCapturedAt() { return capturedAt; }
    public String getDescription() { return description; }
    public Instant getCreatedAt() { return createdAt; }
}
