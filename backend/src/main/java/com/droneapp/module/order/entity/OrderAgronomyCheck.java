package com.droneapp.module.order.entity;

import com.droneapp.module.catalog.enums.AgronomySeverity;
import com.droneapp.module.order.enums.AgronomyCheckOutcome;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "order_agronomy_checks")
public class OrderAgronomyCheck {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Column(name = "rule_id", nullable = false)
    private UUID ruleId;
    @Column(name = "order_task_id")
    private UUID orderTaskId;
    @Column(name = "related_order_task_id")
    private UUID relatedOrderTaskId;
    @Column(name = "related_farming_log_id")
    private UUID relatedFarmingLogId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private AgronomySeverity severity;
    @Column(name = "message_snapshot", nullable = false, columnDefinition = "TEXT")
    private String messageSnapshot;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private AgronomyCheckOutcome outcome;
    @Column(name = "acknowledged_by")
    private UUID acknowledgedBy;
    @Column(name = "acknowledged_at")
    private Instant acknowledgedAt;
    @Column(name = "checked_at", nullable = false)
    private Instant checkedAt;

    protected OrderAgronomyCheck() { }

    public OrderAgronomyCheck(UUID orderId, UUID ruleId, AgronomySeverity severity, String messageSnapshot,
                              AgronomyCheckOutcome outcome, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.ruleId = ruleId;
        this.severity = severity;
        this.messageSnapshot = messageSnapshot;
        this.outcome = outcome;
        this.checkedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getRuleId() { return ruleId; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getRelatedOrderTaskId() { return relatedOrderTaskId; }
    public UUID getRelatedFarmingLogId() { return relatedFarmingLogId; }
    public AgronomySeverity getSeverity() { return severity; }
    public String getMessageSnapshot() { return messageSnapshot; }
    public AgronomyCheckOutcome getOutcome() { return outcome; }
    public UUID getAcknowledgedBy() { return acknowledgedBy; }
    public Instant getAcknowledgedAt() { return acknowledgedAt; }
    public Instant getCheckedAt() { return checkedAt; }
}
