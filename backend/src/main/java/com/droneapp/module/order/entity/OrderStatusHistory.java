package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.ActorType;
import com.droneapp.module.order.enums.OrderStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "order_status_history")
public class OrderStatusHistory {
    @Id
    private UUID id;
    @Column(name = "order_id", nullable = false)
    private UUID orderId;
    @Enumerated(EnumType.STRING)
    @Column(name = "from_status", length = 25)
    private OrderStatus fromStatus;
    @Enumerated(EnumType.STRING)
    @Column(name = "to_status", nullable = false, length = 25)
    private OrderStatus toStatus;
    @Column(name = "changed_by")
    private UUID changedBy;
    @Enumerated(EnumType.STRING)
    @Column(name = "actor_type", nullable = false, length = 10)
    private ActorType actorType;
    @Column(columnDefinition = "TEXT")
    private String note;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String metadata;
    @Column(name = "changed_at", nullable = false)
    private Instant changedAt;

    protected OrderStatusHistory() { }

    public OrderStatusHistory(UUID orderId, OrderStatus fromStatus, OrderStatus toStatus, UUID changedBy,
                              ActorType actorType, String note, String metadata, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.fromStatus = fromStatus;
        this.toStatus = toStatus;
        this.changedBy = changedBy;
        this.actorType = actorType;
        this.note = note;
        this.metadata = metadata;
        this.changedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public OrderStatus getFromStatus() { return fromStatus; }
    public OrderStatus getToStatus() { return toStatus; }
    public UUID getChangedBy() { return changedBy; }
    public ActorType getActorType() { return actorType; }
    public String getNote() { return note; }
    public String getMetadata() { return metadata; }
    public Instant getChangedAt() { return changedAt; }
}
