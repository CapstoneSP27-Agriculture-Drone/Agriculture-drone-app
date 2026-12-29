package com.droneapp.module.order.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.enums.DeclineReasonCode;
import com.droneapp.module.order.enums.MatchingOfferSource;
import com.droneapp.module.order.enums.MatchingOfferStatus;
import com.droneapp.module.partner.entity.PartnerProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "matching_offers")
public class MatchingOffer {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MatchingOfferSource source;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private MatchingOfferStatus status = MatchingOfferStatus.OFFERED;

    @Column(name = "round_no")
    private Short roundNo;

    @Column(name = "search_radius_km", precision = 6, scale = 2)
    private BigDecimal searchRadiusKm;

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

    @Column(name = "seen_at")
    private Instant seenAt;

    @Column(name = "responded_at")
    private Instant respondedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "decline_reason_code", length = 15)
    private DeclineReasonCode declineReasonCode;

    @Column(name = "decline_note", columnDefinition = "TEXT")
    private String declineNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_by")
    private User assignedBy;

    protected MatchingOffer() { }

    public MatchingOffer(ServiceOrder order, PartnerProfile partner, MatchingOfferSource source,
                         BigDecimal distanceKm, Instant offeredAt, Instant expiresAt) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.partner = partner;
        this.source = source;
        this.status = MatchingOfferStatus.OFFERED;
        this.distanceKm = distanceKm;
        this.offeredAt = offeredAt;
        this.expiresAt = expiresAt;
    }

    public static MatchingOffer broadcastOffer(ServiceOrder order, PartnerProfile partner,
                                               short roundNo, short rankNo, BigDecimal distanceKm,
                                               BigDecimal estimatedAmount, Instant offeredAt, Instant expiresAt) {
        MatchingOffer offer = new MatchingOffer(
                order, partner, MatchingOfferSource.AUTO_MATCH, distanceKm, offeredAt, expiresAt);
        offer.roundNo = roundNo;
        offer.rankNo = rankNo;
        offer.searchRadiusKm = partner.getServiceRadiusKm();
        offer.ratingSnapshot = partner.getRatingAvg();
        offer.estimatedAmount = estimatedAmount;
        return offer;
    }

    public void setEstimatedAmount(BigDecimal amount) { this.estimatedAmount = amount; }
    public void markSeen(Instant now) { if (this.seenAt == null) this.seenAt = now; }
    public void markAccepted(Instant now) { this.status = MatchingOfferStatus.ACCEPTED; this.respondedAt = now; }
    public void markSuperseded(Instant now) { this.status = MatchingOfferStatus.SUPERSEDED; if (this.respondedAt == null) this.respondedAt = now; }
    public void markTimeout(Instant now) { this.status = MatchingOfferStatus.TIMEOUT; }
    public void markCancelled(Instant now) { this.status = MatchingOfferStatus.CANCELLED; if (this.respondedAt == null) this.respondedAt = now; }
    public void markWithdrawn(Instant now) { this.status = MatchingOfferStatus.WITHDRAWN; }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public PartnerProfile getPartner() { return partner; }
    public MatchingOfferSource getSource() { return source; }
    public MatchingOfferStatus getStatus() { return status; }
    public Short getRoundNo() { return roundNo; }
    public BigDecimal getSearchRadiusKm() { return searchRadiusKm; }
    public Short getRankNo() { return rankNo; }
    public BigDecimal getDistanceKm() { return distanceKm; }
    public BigDecimal getMatchScore() { return matchScore; }
    public BigDecimal getRatingSnapshot() { return ratingSnapshot; }
    public BigDecimal getEstimatedAmount() { return estimatedAmount; }
    public Instant getOfferedAt() { return offeredAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getSeenAt() { return seenAt; }
    public Instant getRespondedAt() { return respondedAt; }
    public DeclineReasonCode getDeclineReasonCode() { return declineReasonCode; }
    public String getDeclineNote() { return declineNote; }
    public User getAssignedBy() { return assignedBy; }
}
