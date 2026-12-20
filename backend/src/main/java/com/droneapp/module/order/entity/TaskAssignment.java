package com.droneapp.module.order.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.order.enums.TaskAssignmentStatus;
import com.droneapp.module.partner.entity.Drone;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "task_assignments")
public class TaskAssignment {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_task_id", nullable = false)
    private OrderTask orderTask;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "drone_id", nullable = false)
    private Drone drone;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "pilot_user_id", nullable = false)
    private User pilotUser;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "assigned_by", nullable = false)
    private User assignedBy;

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

    public TaskAssignment(OrderTask orderTask, Drone drone, User pilotUser, User assignedBy,
                          Instant plannedStartAt, Instant plannedEndAt, String note, Instant now) {
        this.id = UUID.randomUUID();
        this.orderTask = orderTask;
        this.drone = drone;
        this.pilotUser = pilotUser;
        this.assignedBy = assignedBy;
        this.plannedStartAt = plannedStartAt;
        this.plannedEndAt = plannedEndAt;
        this.status = TaskAssignmentStatus.ASSIGNED;
        this.note = note;
        this.assignedAt = now;
    }

    public UUID getId() { return id; }
    public OrderTask getOrderTask() { return orderTask; }
    public Drone getDrone() { return drone; }
    public User getPilotUser() { return pilotUser; }
    public User getAssignedBy() { return assignedBy; }
    public Instant getPlannedStartAt() { return plannedStartAt; }
    public Instant getPlannedEndAt() { return plannedEndAt; }
    public TaskAssignmentStatus getStatus() { return status; }
    public String getNote() { return note; }
    public Instant getAssignedAt() { return assignedAt; }
    public Instant getReleasedAt() { return releasedAt; }
}
