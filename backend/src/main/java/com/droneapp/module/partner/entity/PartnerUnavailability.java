package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.UnavailabilityReason;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "partner_unavailabilities")
public class PartnerUnavailability {
    @Id
    private UUID id;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "pilot_user_id")
    private UUID pilotUserId;
    @Column(name = "drone_id")
    private UUID droneId;
    @Enumerated(EnumType.STRING)
    @Column(name = "reason_type", nullable = false, length = 20)
    private UnavailabilityReason reasonType;
    @Column(name = "start_at", nullable = false)
    private Instant startAt;
    @Column(name = "end_at", nullable = false)
    private Instant endAt;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected PartnerUnavailability() { }

    public PartnerUnavailability(UUID partnerId, UUID pilotUserId, UUID droneId, UnavailabilityReason reasonType,
                                 Instant startAt, Instant endAt, String note, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.partnerId = partnerId;
        this.pilotUserId = pilotUserId;
        this.droneId = droneId;
        this.reasonType = reasonType;
        this.startAt = startAt;
        this.endAt = endAt;
        this.note = note;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPartnerId() { return partnerId; }
    public UUID getPilotUserId() { return pilotUserId; }
    public UUID getDroneId() { return droneId; }
    public UnavailabilityReason getReasonType() { return reasonType; }
    public Instant getStartAt() { return startAt; }
    public Instant getEndAt() { return endAt; }
    public String getNote() { return note; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
}
