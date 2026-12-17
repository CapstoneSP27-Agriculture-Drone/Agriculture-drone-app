package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.DeclineReasonCode;
import com.droneapp.module.order.enums.MatchingOfferSource;
import com.droneapp.module.order.enums.MatchingOfferStatus;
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
@Table(name = "matching_offers")
public class MatchingOffer {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "round_id")
    private UUID roundId;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MatchingOfferSource source;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private MatchingOfferStatus status = MatchingOfferStatus.OFFERED;
    @Column(name = "rank_no")
    private Short rankNo;
    @Column(name = "distance_km", nullable = false, precision = 8, scale = 2)
    private BigDecimal distanceKm;
    @Column(name = "match_score", precision = 6, scale = 4)
    private BigDecimal matchScore;
    @Column(name = "rating_snapshot", precision = 3, scale = 2)
    private BigDecimal ratingSnapshot;
    @Column(name = "estimated_amount", precision = 14, scale = 0)
    private BigDecimal estimatedAmount;
    @Column(name = "offered_at", nullable = false)
    private Instant offeredAt;
    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;
    @Column(name = "responded_at")
    private Instant respondedAt;
    @Enumerated(EnumType.STRING)
    @Column(name = "decline_reason_code", length = 15)
    private DeclineReasonCode declineReasonCode;
    @Column(name = "decline_note", columnDefinition = "TEXT")
    private String declineNote;
    @Column(name = "assigned_by")
    private UUID assignedBy;

    protected MatchingOffer() { }

    public MatchingOffer(UUID orderId, UUID roundId, UUID partnerId, MatchingOfferSource source,
                         BigDecimal distanceKm, Instant offeredAt, Instant expiresAt) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.roundId = roundId;
        this.partnerId = partnerId;
        this.source = source;
        this.status = MatchingOfferStatus.OFFERED;
        this.distanceKm = distanceKm;
        this.offeredAt = offeredAt;
        this.expiresAt = expiresAt;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getRoundId() { return roundId; }
    public UUID getPartnerId() { return partnerId; }
    public MatchingOfferSource getSource() { return source; }
    public MatchingOfferStatus getStatus() { return status; }
    public Short getRankNo() { return rankNo; }
    public BigDecimal getDistanceKm() { return distanceKm; }
    public BigDecimal getMatchScore() { return matchScore; }
    public BigDecimal getRatingSnapshot() { return ratingSnapshot; }
    public BigDecimal getEstimatedAmount() { return estimatedAmount; }
    public Instant getOfferedAt() { return offeredAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getRespondedAt() { return respondedAt; }
    public DeclineReasonCode getDeclineReasonCode() { return declineReasonCode; }
    public String getDeclineNote() { return declineNote; }
    public UUID getAssignedBy() { return assignedBy; }
}
