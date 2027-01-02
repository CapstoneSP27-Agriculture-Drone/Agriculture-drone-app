package com.droneapp.module.execution.entity;

import com.droneapp.module.order.entity.ServiceOrder;
import com.droneapp.module.partner.entity.Drone;
import com.droneapp.module.partner.entity.PartnerProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "execution_logs")
public class ExecutionLog {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false)
    private ServiceOrder order;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "drone_id")
    private Drone drone;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "partner_id", nullable = false)
    private PartnerProfile partner;

    @Column(name = "flight_date", nullable = false)
    private LocalDate flightDate;

    @Column(name = "sprayed_area_ha", nullable = false, precision = 10, scale = 4)
    private BigDecimal sprayedAreaHa;

    @Column(name = "unfinished_reason", columnDefinition = "TEXT")
    private String unfinishedReason;

    @Column(name = "flight_log_photo_url", columnDefinition = "TEXT")
    private String flightLogPhotoUrl;

    @Column(name = "planned_continuation", nullable = false)
    private boolean plannedContinuation;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ExecutionLog() { }

    public ExecutionLog(ServiceOrder order, Drone drone, PartnerProfile partner, LocalDate flightDate,
                        BigDecimal sprayedAreaHa, String unfinishedReason, String flightLogPhotoUrl,
                        boolean plannedContinuation, Instant now) {
        this.id = UUID.randomUUID();
        this.order = order;
        this.drone = drone;
        this.partner = partner;
        this.flightDate = flightDate;
        this.sprayedAreaHa = sprayedAreaHa;
        this.unfinishedReason = unfinishedReason == null || unfinishedReason.isBlank() ? null : unfinishedReason.strip();
        this.flightLogPhotoUrl = flightLogPhotoUrl == null || flightLogPhotoUrl.isBlank() ? null : flightLogPhotoUrl.strip();
        this.plannedContinuation = plannedContinuation;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public ServiceOrder getOrder() { return order; }
    public Drone getDrone() { return drone; }
    public PartnerProfile getPartner() { return partner; }
    public LocalDate getFlightDate() { return flightDate; }
    public BigDecimal getSprayedAreaHa() { return sprayedAreaHa; }
    public String getUnfinishedReason() { return unfinishedReason; }
    public String getFlightLogPhotoUrl() { return flightLogPhotoUrl; }
    public boolean isPlannedContinuation() { return plannedContinuation; }
    public Instant getCreatedAt() { return createdAt; }
}
