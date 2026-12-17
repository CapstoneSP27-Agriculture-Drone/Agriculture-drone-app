package com.droneapp.module.payment.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "reviews")
public class Review {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false, unique = true)
    private UUID orderId;
    @Column(name = "farmer_id", nullable = false)
    private UUID farmerId;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "pilot_user_id")
    private UUID pilotUserId;
    @Column(nullable = false)
    private short rating;
    @Column(name = "punctuality_rating")
    private Short punctualityRating;
    @Column(name = "quality_rating")
    private Short qualityRating;
    @Column(name = "communication_rating")
    private Short communicationRating;
    @Column(columnDefinition = "TEXT")
    private String comment;
    @Column(name = "partner_reply", columnDefinition = "TEXT")
    private String partnerReply;
    @Column(name = "replied_at")
    private Instant repliedAt;
    @Column(name = "is_hidden", nullable = false)
    private boolean hidden;
    @Column(name = "hidden_by")
    private UUID hiddenBy;
    @Column(name = "hidden_reason", columnDefinition = "TEXT")
    private String hiddenReason;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Review() { }

    public Review(UUID orderId, UUID farmerId, UUID partnerId, UUID pilotUserId, short rating, String comment, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.farmerId = farmerId;
        this.partnerId = partnerId;
        this.pilotUserId = pilotUserId;
        this.rating = rating;
        this.comment = comment;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getFarmerId() { return farmerId; }
    public UUID getPartnerId() { return partnerId; }
    public UUID getPilotUserId() { return pilotUserId; }
    public short getRating() { return rating; }
    public Short getPunctualityRating() { return punctualityRating; }
    public Short getQualityRating() { return qualityRating; }
    public Short getCommunicationRating() { return communicationRating; }
    public String getComment() { return comment; }
    public String getPartnerReply() { return partnerReply; }
    public Instant getRepliedAt() { return repliedAt; }
    public boolean isHidden() { return hidden; }
    public UUID getHiddenBy() { return hiddenBy; }
    public String getHiddenReason() { return hiddenReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
