package com.droneapp.module.order.entity;

import com.droneapp.module.order.enums.TaskAssignmentStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "task_assignments")
public class TaskAssignment {
    @Id
    private UUID id;
    @Column(name = "order_task_id", nullable = false)
    private UUID orderTaskId;
    @Column(name = "drone_id", nullable = false)
    private UUID droneId;
    @Column(name = "pilot_user_id", nullable = false)
    private UUID pilotUserId;
    @Column(name = "assigned_by", nullable = false)
    private UUID assignedBy;
    @Column(name = "planned_start_at", nullable = false)
    private Instant plannedStartAt;
    @Column(name = "planned_end_at", nullable = false)
    private Instant plannedEndAt;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private TaskAssignmentStatus status = TaskAssignmentStatus.ASSIGNED;
    @Column(columnDefinition = "TEXT")
    private String note;
    @Column(name = "assigned_at", nullable = false)
    private Instant assignedAt;
    @Column(name = "released_at")
    private Instant releasedAt;

    protected TaskAssignment() { }

    public TaskAssignment(UUID orderTaskId, UUID droneId, UUID pilotUserId, UUID assignedBy,
                          Instant plannedStartAt, Instant plannedEndAt, String note, Instant now) {
        this.id = UUID.randomUUID();
        this.orderTaskId = orderTaskId;
        this.droneId = droneId;
        this.pilotUserId = pilotUserId;
        this.assignedBy = assignedBy;
        this.plannedStartAt = plannedStartAt;
        this.plannedEndAt = plannedEndAt;
        this.status = TaskAssignmentStatus.ASSIGNED;
        this.note = note;
        this.assignedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderTaskId() { return orderTaskId; }
    public UUID getDroneId() { return droneId; }
    public UUID getPilotUserId() { return pilotUserId; }
    public UUID getAssignedBy() { return assignedBy; }
    public Instant getPlannedStartAt() { return plannedStartAt; }
    public Instant getPlannedEndAt() { return plannedEndAt; }
    public TaskAssignmentStatus getStatus() { return status; }
    public String getNote() { return note; }
    public Instant getAssignedAt() { return assignedAt; }
    public Instant getReleasedAt() { return releasedAt; }
}
