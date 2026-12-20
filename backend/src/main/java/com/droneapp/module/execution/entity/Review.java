package com.droneapp.module.execution.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.partner.entity.PartnerProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "reviews")
public class Review {
    @Id
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, unique = true)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "farmer_id", nullable = false)
    private User farmer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pilot_user_id")
    private User pilotUser;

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

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hidden_by")
    private User hiddenBy;

    @Column(name = "hidden_reason", columnDefinition = "TEXT")
    private String hiddenReason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Review() { }

    public Review(ServiceOrder order, User farmer, PartnerProfile partner, User pilotUser, short rating,
                  String comment, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.farmer = farmer;
        this.partner = partner;
        this.pilotUser = pilotUser;
        this.rating = rating;
        this.comment = comment;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public User getFarmer() { return farmer; }
    public PartnerProfile getPartner() { return partner; }
    public User getPilotUser() { return pilotUser; }
    public short getRating() { return rating; }
    public Short getPunctualityRating() { return punctualityRating; }
    public Short getQualityRating() { return qualityRating; }
    public Short getCommunicationRating() { return communicationRating; }
    public String getComment() { return comment; }
    public String getPartnerReply() { return partnerReply; }
    public Instant getRepliedAt() { return repliedAt; }
    public boolean isHidden() { return hidden; }
    public User getHiddenBy() { return hiddenBy; }
    public String getHiddenReason() { return hiddenReason; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
