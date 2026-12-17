package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.PilotStatus;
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
@Table(name = "pilot_profiles")
public class PilotProfile {
    @Id
    @Column(name = "user_id")
    private UUID userId;
    @Column(name = "partner_id", nullable = false)
    private UUID partnerId;
    @Column(name = "is_owner", nullable = false)
    private boolean owner;
    @Column(name = "employee_code", length = 30)
    private String employeeCode;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private PilotStatus status = PilotStatus.ACTIVE;
    @Column(name = "years_experience")
    private Short yearsExperience;
    @Column(name = "total_flight_hours", nullable = false, precision = 10, scale = 1)
    private BigDecimal totalFlightHours = BigDecimal.ZERO;
    @Column(name = "joined_at", nullable = false)
    private Instant joinedAt;
    @Column(name = "left_at")
    private Instant leftAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected PilotProfile() { }

    public PilotProfile(UUID userId, UUID partnerId, boolean owner, Instant now) {
        this.userId = userId;
        this.partnerId = partnerId;
        this.owner = owner;
        this.status = PilotStatus.ACTIVE;
        this.joinedAt = now;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getUserId() { return userId; }
    public UUID getPartnerId() { return partnerId; }
    public boolean isOwner() { return owner; }
    public String getEmployeeCode() { return employeeCode; }
    public PilotStatus getStatus() { return status; }
    public Short getYearsExperience() { return yearsExperience; }
    public BigDecimal getTotalFlightHours() { return totalFlightHours; }
    public Instant getJoinedAt() { return joinedAt; }
    public Instant getLeftAt() { return leftAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
