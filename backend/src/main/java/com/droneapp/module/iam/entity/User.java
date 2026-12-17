package com.droneapp.module.iam.entity;

import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.Role;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** app_users — no password column by design (RB-01). */
@Entity
@Table(name = "app_users")
public class User {
    @Id
    private UUID id;
    @Column(name = "full_name", length = 100)
    private String fullName;
    @Column(length = 254)
    private String email;
    @Column(name = "date_of_birth")
    private LocalDate dateOfBirth;
    @Column(name = "avatar_url", columnDefinition = "TEXT")
    private String avatarUrl;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Role role;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AccountStatus status;
    @Column(name = "locked_reason", columnDefinition = "TEXT")
    private String lockedReason;
    @Column(name = "last_login_at")
    private Instant lastLoginAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;
    @Version
    @Column(nullable = false)
    private long version;

    protected User() { }

    public User(Role role, String fullName, Instant now) {
        this.id = UUID.randomUUID();
        this.role = role;
        this.fullName = fullName == null || fullName.isBlank() ? null : fullName.strip();
        this.status = AccountStatus.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public boolean isActive() { return status == AccountStatus.ACTIVE && deletedAt == null; }
    public void recordLogin(Instant now) { this.lastLoginAt = now; this.updatedAt = now; }
    public void rename(String fullName) { this.fullName = fullName == null ? null : fullName.strip(); }
    public void updateProfile(String fullName, String email, LocalDate dateOfBirth, String avatarUrl) {
        this.fullName = fullName == null ? null : fullName.strip();
        this.email = normalize(email);
        this.dateOfBirth = dateOfBirth;
        this.avatarUrl = normalize(avatarUrl);
    }
    public void changeRole(Role role) { this.role = role; }
    public void changeStatus(AccountStatus status) { this.status = status; }
    public void lock(String reason, Instant now) { this.status = AccountStatus.LOCKED; this.lockedReason = reason; this.updatedAt = now; }
    public void softDelete(Instant now) { this.deletedAt = now; this.updatedAt = now; }

    public UUID getId() { return id; }
    public String getFullName() { return fullName; }
    public String getEmail() { return email; }
    public LocalDate getDateOfBirth() { return dateOfBirth; }
    public String getAvatarUrl() { return avatarUrl; }
    public Role getRole() { return role; }
    public AccountStatus getStatus() { return status; }
    public String getLockedReason() { return lockedReason; }
    public Instant getLastLoginAt() { return lastLoginAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public long getVersion() { return version; }

    private static String normalize(String value) {
        if (value == null || value.isBlank()) return null;
        return value.strip();
    }
}
