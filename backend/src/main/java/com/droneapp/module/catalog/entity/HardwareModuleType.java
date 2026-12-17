package com.droneapp.module.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "hardware_module_types")
public class HardwareModuleType {
    @Id
    private UUID id;
    @Column(name = "hardware_group_id", nullable = false)
    private UUID hardwareGroupId;
    @Column(nullable = false, unique = true, length = 40)
    private String code;
    @Column(nullable = false, length = 100)
    private String name;
    @Column(columnDefinition = "TEXT")
    private String description;
    @Column(name = "is_active", nullable = false)
    private boolean active = true;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected HardwareModuleType() { }

    public HardwareModuleType(UUID hardwareGroupId, String code, String name, String description, Instant now) {
        this.id = UUID.randomUUID();
        this.hardwareGroupId = hardwareGroupId;
        this.code = code;
        this.name = name;
        this.description = description;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getHardwareGroupId() { return hardwareGroupId; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
