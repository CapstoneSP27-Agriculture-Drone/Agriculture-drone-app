package com.droneapp.module.payment.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "contract_templates")
public class ContractTemplate {
    @Id
    private UUID id;
    @Column(nullable = false, length = 40)
    private String code;
    @Column(name = "version_no", nullable = false)
    private int versionNo;
    @Column(nullable = false, length = 200)
    private String title;
    @Column(name = "body_template", nullable = false, columnDefinition = "TEXT")
    private String bodyTemplate;
    @Column(name = "is_active", nullable = false)
    private boolean active = true;
    @Column(name = "effective_from", nullable = false)
    private Instant effectiveFrom;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ContractTemplate() { }

    public ContractTemplate(String code, int versionNo, String title, String bodyTemplate,
                            Instant effectiveFrom, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.code = code;
        this.versionNo = versionNo;
        this.title = title;
        this.bodyTemplate = bodyTemplate;
        this.active = true;
        this.effectiveFrom = effectiveFrom;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public String getCode() { return code; }
    public int getVersionNo() { return versionNo; }
    public String getTitle() { return title; }
    public String getBodyTemplate() { return bodyTemplate; }
    public boolean isActive() { return active; }
    public Instant getEffectiveFrom() { return effectiveFrom; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
}
