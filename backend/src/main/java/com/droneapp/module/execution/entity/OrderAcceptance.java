package com.droneapp.module.execution.entity;

import com.droneapp.module.execution.enums.AcceptanceDecision;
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
@Table(name = "order_acceptances")
public class OrderAcceptance {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "decided_by")
    private UUID decidedBy;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private AcceptanceDecision decision;
    @Column(name = "is_auto", nullable = false)
    private boolean auto;
    @Column(name = "coverage_pct_reported", precision = 5, scale = 2)
    private BigDecimal coveragePctReported;
    @Column(columnDefinition = "TEXT")
    private String comment;
    @Column(name = "dispute_id")
    private UUID disputeId;
    @Column(name = "decided_at", nullable = false)
    private Instant decidedAt;

    protected OrderAcceptance() { }

    public OrderAcceptance(UUID orderId, UUID decidedBy, AcceptanceDecision decision, boolean auto,
                           BigDecimal coveragePctReported, String comment, UUID disputeId, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.decidedBy = decidedBy;
        this.decision = decision;
        this.auto = auto;
        this.coveragePctReported = coveragePctReported;
        this.comment = comment;
        this.disputeId = disputeId;
        this.decidedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getDecidedBy() { return decidedBy; }
    public AcceptanceDecision getDecision() { return decision; }
    public boolean isAuto() { return auto; }
    public BigDecimal getCoveragePctReported() { return coveragePctReported; }
    public String getComment() { return comment; }
    public UUID getDisputeId() { return disputeId; }
    public Instant getDecidedAt() { return decidedAt; }
}
