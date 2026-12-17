package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.MatchingRoundEndReason;
import com.droneapp.module.order.enums.NoCandidateReason;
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
@Table(name = "matching_rounds")
public class MatchingRound {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "policy_id", nullable = false)
    private UUID policyId;
    @Column(name = "round_no", nullable = false)
    private int roundNo;
    @Column(name = "search_radius_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal searchRadiusKm;
    @Column(name = "started_at", nullable = false)
    private Instant startedAt;
    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;
    @Column(name = "ended_at")
    private Instant endedAt;
    @Enumerated(EnumType.STRING)
    @Column(name = "end_reason", length = 15)
    private MatchingRoundEndReason endReason;
    @Column(name = "candidate_count", nullable = false)
    private int candidateCount;
    @Enumerated(EnumType.STRING)
    @Column(name = "no_candidate_reason", length = 25)
    private NoCandidateReason noCandidateReason;

    protected MatchingRound() { }

    public MatchingRound(UUID orderId, UUID policyId, int roundNo, BigDecimal searchRadiusKm,
                         Instant startedAt, Instant expiresAt) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.policyId = policyId;
        this.roundNo = roundNo;
        this.searchRadiusKm = searchRadiusKm;
        this.startedAt = startedAt;
        this.expiresAt = expiresAt;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getPolicyId() { return policyId; }
    public int getRoundNo() { return roundNo; }
    public BigDecimal getSearchRadiusKm() { return searchRadiusKm; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getEndedAt() { return endedAt; }
    public MatchingRoundEndReason getEndReason() { return endReason; }
    public int getCandidateCount() { return candidateCount; }
    public NoCandidateReason getNoCandidateReason() { return noCandidateReason; }
}
