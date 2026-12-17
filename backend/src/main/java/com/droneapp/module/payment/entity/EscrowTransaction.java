package com.droneapp.module.payment.entity;

import com.droneapp.module.payment.enums.EscrowActorType;
import com.droneapp.module.payment.enums.EscrowTxnStatus;
import com.droneapp.module.payment.enums.EscrowTxnType;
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
@Table(name = "escrow_transactions")
public class EscrowTransaction {
    @Id
    private UUID id;
    @Column(name = "escrow_hold_id", nullable = false)
    private UUID escrowHoldId;
    @Enumerated(EnumType.STRING)
    @Column(name = "txn_type", nullable = false, length = 20)
    private EscrowTxnType txnType;
    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private EscrowTxnStatus status = EscrowTxnStatus.SUCCEEDED;
    @Column(name = "dispute_id")
    private UUID disputeId;
    @Column(name = "provider_reference", length = 100)
    private String providerReference;
    @Column(name = "performed_by")
    private UUID performedBy;
    @Enumerated(EnumType.STRING)
    @Column(name = "actor_type", nullable = false, length = 10)
    private EscrowActorType actorType;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "idempotency_key", nullable = false, unique = true, length = 80)
    private String idempotencyKey;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected EscrowTransaction() { }

    public EscrowTransaction(UUID escrowHoldId, EscrowTxnType txnType, BigDecimal amount, EscrowTxnStatus status,
                             UUID disputeId, UUID performedBy, EscrowActorType actorType, String note,
                             String idempotencyKey, Instant now) {
        this.id = UUID.randomUUID();
        this.escrowHoldId = escrowHoldId;
        this.txnType = txnType;
        this.amount = amount;
        this.status = status;
        this.disputeId = disputeId;
        this.performedBy = performedBy;
        this.actorType = actorType;
        this.note = note;
        this.idempotencyKey = idempotencyKey;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public UUID getEscrowHoldId() { return escrowHoldId; }
    public EscrowTxnType getTxnType() { return txnType; }
    public BigDecimal getAmount() { return amount; }
    public EscrowTxnStatus getStatus() { return status; }
    public UUID getDisputeId() { return disputeId; }
    public String getProviderReference() { return providerReference; }
    public UUID getPerformedBy() { return performedBy; }
    public EscrowActorType getActorType() { return actorType; }
    public String getNote() { return note; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public Instant getCreatedAt() { return createdAt; }
}
