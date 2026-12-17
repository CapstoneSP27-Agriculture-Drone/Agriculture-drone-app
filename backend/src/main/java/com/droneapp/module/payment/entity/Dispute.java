package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.ContractParty;
import com.droneapp.module.payment.enums.DisputeReasonCode;
import com.droneapp.module.payment.enums.DisputeResolutionType;
import com.droneapp.module.payment.enums.DisputeStatus;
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
@Table(name = "disputes")
public class Dispute {
    @Id
    private UUID id;
    @Column(name = "dispute_code", nullable = false, unique = true, length = 20)
    private String disputeCode;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "escrow_hold_id")
    private UUID escrowHoldId;
    @Column(name = "raised_by", nullable = false)
    private UUID raisedBy;
    @Enumerated(EnumType.STRING)
    @Column(name = "raised_by_party", nullable = false, length = 10)
    private ContractParty raisedByParty;
    @Enumerated(EnumType.STRING)
    @Column(name = "reason_code", nullable = false, length = 25)
    private DisputeReasonCode reasonCode;
    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;
    @Column(name = "claimed_refund_amount", precision = 14, scale = 0)
    private BigDecimal claimedRefundAmount;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private DisputeStatus status = DisputeStatus.OPEN;
    @Column(name = "assigned_admin_id")
    private UUID assignedAdminId;
    @Enumerated(EnumType.STRING)
    @Column(name = "resolution_type", length = 15)
    private DisputeResolutionType resolutionType;
    @Column(name = "resolved_refund_amount", precision = 14, scale = 0)
    private BigDecimal resolvedRefundAmount;
    @Column(name = "resolved_release_amount", precision = 14, scale = 0)
    private BigDecimal resolvedReleaseAmount;
    @Column(name = "resolution_note", columnDefinition = "TEXT")
    private String resolutionNote;
    @Column(name = "resolved_by")
    private UUID resolvedBy;
    @Column(name = "resolved_at")
    private Instant resolvedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Dispute() { }

    public Dispute(String disputeCode, UUID orderId, UUID escrowHoldId, UUID raisedBy, ContractParty raisedByParty,
                   DisputeReasonCode reasonCode, String description, BigDecimal claimedRefundAmount, Instant now) {
        this.id = UUID.randomUUID();
        this.disputeCode = disputeCode;
        this.orderId = orderId;
        this.escrowHoldId = escrowHoldId;
        this.raisedBy = raisedBy;
        this.raisedByParty = raisedByParty;
        this.reasonCode = reasonCode;
        this.description = description;
        this.claimedRefundAmount = claimedRefundAmount;
        this.status = DisputeStatus.OPEN;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getDisputeCode() { return disputeCode; }
    public UUID getOrderId() { return orderId; }
    public UUID getEscrowHoldId() { return escrowHoldId; }
    public UUID getRaisedBy() { return raisedBy; }
    public ContractParty getRaisedByParty() { return raisedByParty; }
    public DisputeReasonCode getReasonCode() { return reasonCode; }
    public String getDescription() { return description; }
    public BigDecimal getClaimedRefundAmount() { return claimedRefundAmount; }
    public DisputeStatus getStatus() { return status; }
    public UUID getAssignedAdminId() { return assignedAdminId; }
    public DisputeResolutionType getResolutionType() { return resolutionType; }
    public BigDecimal getResolvedRefundAmount() { return resolvedRefundAmount; }
    public BigDecimal getResolvedReleaseAmount() { return resolvedReleaseAmount; }
    public String getResolutionNote() { return resolutionNote; }
    public UUID getResolvedBy() { return resolvedBy; }
    public Instant getResolvedAt() { return resolvedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
