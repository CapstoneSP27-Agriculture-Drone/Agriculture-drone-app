package com.droneapp.module.iam.entity;

import com.droneapp.module.iam.enums.PushStatus;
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
@Table(name = "notifications")
public class Notification {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 40)
    private String type;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String body;

    @Column(name = "ref_type", length = 30)
    private String refType;

    @Column(name = "ref_id")
    private UUID refId;

    @Enumerated(EnumType.STRING)
    @Column(name = "push_status", nullable = false, length = 10)
    private PushStatus pushStatus = PushStatus.NONE;

    @Column(name = "read_at")
    private Instant readAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Notification() { }

    public Notification(User user, String type, String title, String body, String refType, UUID refId,
                        PushStatus pushStatus, Instant now) {
        this.id = UUID.randomUUID();
        this.user = user;
        this.type = type;
        this.title = title;
        this.body = body;
        this.refType = refType;
        this.refId = refId;
        this.pushStatus = pushStatus == null ? PushStatus.NONE : pushStatus;
        this.createdAt = now;
    }

    public void markRead(Instant now) { this.readAt = now; }
    public void updatePushStatus(PushStatus status) { this.pushStatus = status; }

    public UUID getId() { return id; }
    public User getUser() { return user; }
    public String getType() { return type; }
    public String getTitle() { return title; }
    public String getBody() { return body; }
    public String getRefType() { return refType; }
    public UUID getRefId() { return refId; }
    public PushStatus getPushStatus() { return pushStatus; }
    public Instant getReadAt() { return readAt; }
    public Instant getCreatedAt() { return createdAt; }
}
