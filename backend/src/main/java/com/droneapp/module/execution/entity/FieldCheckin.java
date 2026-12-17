package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.CheckinType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "field_checkins")
public class FieldCheckin {
    @Id
    private UUID id;
    @Column(name = "order_task_id", nullable = false)
    private UUID orderTaskId;
    @Column(name = "pilot_user_id", nullable = false)
    private UUID pilotUserId;
    @Column(name = "drone_id")
    private UUID droneId;
    @Enumerated(EnumType.STRING)
    @Column(name = "checkin_type", nullable = false, length = 10)
    private CheckinType checkinType;
    @Column(nullable = false)
    private double lat;
    @Column(nullable = false)
    private double lng;
    @Column(name = "gps_accuracy_m", precision = 7, scale = 2)
    private BigDecimal gpsAccuracyM;
    @Column(name = "distance_to_field_m", precision = 10, scale = 2)
    private BigDecimal distanceToFieldM;
    @Column(name = "is_within_geofence", nullable = false)
    private boolean withinGeofence;
    @Column(name = "photo_storage_key", columnDefinition = "TEXT")
    private String photoStorageKey;
    @Column(name = "device_id")
    private UUID deviceId;
    @Column(name = "captured_at", nullable = false)
    private Instant capturedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected FieldCheckin() { }

    public FieldCheckin(UUID orderTaskId, UUID pilotUserId, UUID droneId, CheckinType checkinType,
                        double lat, double lng, BigDecimal gpsAccuracyM, String photoStorageKey,
                        UUID deviceId, Instant capturedAt, Instant now) {
        this.id = UUID.randomUUID();
        this.orderTaskId = orderTaskId;
        this.pilotUserId = pilotUserId;
        this.droneId = droneId;
        this.checkinType = checkinType;
        this.lat = lat;
        this.lng = lng;
        this.gpsAccuracyM = gpsAccuracyM;
        this.photoStorageKey = photoStorageKey;
        this.deviceId = deviceId;
        this.capturedAt = capturedAt;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getPilotUserId() { return pilotUserId; }
    public UUID getDroneId() { return droneId; }
    public CheckinType getCheckinType() { return checkinType; }
    public double getLat() { return lat; }
    public double getLng() { return lng; }
    public BigDecimal getGpsAccuracyM() { return gpsAccuracyM; }
    public BigDecimal getDistanceToFieldM() { return distanceToFieldM; }
    public boolean isWithinGeofence() { return withinGeofence; }
    public String getPhotoStorageKey() { return photoStorageKey; }
    public UUID getDeviceId() { return deviceId; }
    public Instant getCapturedAt() { return capturedAt; }
    public Instant getCreatedAt() { return createdAt; }
}
