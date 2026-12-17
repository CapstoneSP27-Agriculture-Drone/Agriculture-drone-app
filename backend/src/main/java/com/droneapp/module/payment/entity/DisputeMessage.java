package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.DisputeSenderParty;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "dispute_messages")
public class DisputeMessage {
    @Id
    private UUID id;
    @Column(name = "dispute_id", nullable = false)
    private UUID disputeId;
    @Column(name = "sender_id", nullable = false)
    private UUID senderId;
    @Enumerated(EnumType.STRING)
    @Column(name = "sender_party", nullable = false, length = 10)
    private DisputeSenderParty senderParty;
    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;
    @Column(name = "attachment_url", columnDefinition = "TEXT")
    private String attachmentUrl;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected DisputeMessage() { }

    public DisputeMessage(UUID disputeId, UUID senderId, DisputeSenderParty senderParty, String message,
                          String attachmentUrl, Instant now) {
        this.id = UUID.randomUUID();
        this.disputeId = disputeId;
        this.senderId = senderId;
        this.senderParty = senderParty;
        this.message = message;
        this.attachmentUrl = attachmentUrl;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getDisputeId() { return disputeId; }
    public UUID getSenderId() { return senderId; }
    public DisputeSenderParty getSenderParty() { return senderParty; }
    public String getMessage() { return message; }
    public String getAttachmentUrl() { return attachmentUrl; }
    public Instant getCreatedAt() { return createdAt; }
}
