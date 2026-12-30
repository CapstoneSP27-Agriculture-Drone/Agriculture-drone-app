package com.droneapp.module.partner.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.entity.ServiceOrder;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "partner_violations")
public class PartnerViolation {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id")
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "recorded_by", nullable = false)
    private User recordedBy;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String reason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected PartnerViolation() { }

    public PartnerViolation(PartnerProfile partner, ServiceOrder order, User recordedBy,
                            String reason, Instant now) {
        this.id = UUID.randomUUID();
        this.partner = partner;
        this.order = order;
        this.recordedBy = recordedBy;
        this.reason = reason.strip();
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public PartnerProfile getPartner() { return partner; }
    public ServiceOrder getOrder() { return order; }
    public User getRecordedBy() { return recordedBy; }
    public String getReason() { return reason; }
    public Instant getCreatedAt() { return createdAt; }
}
