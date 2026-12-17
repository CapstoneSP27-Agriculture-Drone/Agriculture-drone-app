package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.InvitationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "pilot_invitations")
public class PilotInvitation {
    @Id
    private UUID id;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "invited_by", nullable = false)
    private UUID invitedBy;
    @Column(name = "invitee_phone", nullable = false, length = 20)
    private String inviteePhone;
    @Column(name = "invitee_name", nullable = false, length = 100)
    private String inviteeName;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private InvitationStatus status = InvitationStatus.PENDING;
    @Column(name = "invitee_user_id")
    private UUID inviteeUserId;
    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;
    @Column(name = "responded_at")
    private Instant respondedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected PilotInvitation() { }

    public PilotInvitation(UUID partnerId, UUID invitedBy, String inviteePhone, String inviteeName,
                           Instant expiresAt, Instant now) {
        this.id = UUID.randomUUID();
        this.partnerId = partnerId;
        this.invitedBy = invitedBy;
        this.inviteePhone = inviteePhone;
        this.inviteeName = inviteeName;
        this.status = InvitationStatus.PENDING;
        this.expiresAt = expiresAt;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getPartnerId() { return partnerId; }
    public UUID getInvitedBy() { return invitedBy; }
    public String getInviteePhone() { return inviteePhone; }
    public String getInviteeName() { return inviteeName; }
    public InvitationStatus getStatus() { return status; }
    public UUID getInviteeUserId() { return inviteeUserId; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getRespondedAt() { return respondedAt; }
    public Instant getCreatedAt() { return createdAt; }
}
