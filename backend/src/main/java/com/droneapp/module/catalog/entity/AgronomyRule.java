package com.droneapp.module.catalog.entity;

import com.droneapp.module.catalog.enums.AgronomyRuleType;
import com.droneapp.module.catalog.enums.AgronomySeverity;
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
@Table(name = "agronomy_rules")
public class AgronomyRule {
    @Id
    private UUID id;
    @Column(name = "rule_code", nullable = false, unique = true, length = 40)
    private String ruleCode;
    @Column(nullable = false, length = 200)
    private String name;
    @Enumerated(EnumType.STRING)
    @Column(name = "rule_type", nullable = false, length = 20)
    private AgronomyRuleType ruleType;
    @Column(name = "service_id", nullable = false)
    private UUID serviceId;
    @Column(name = "related_service_id")
    private UUID relatedServiceId;
    @Column(name = "crop_type_id")
    private UUID cropTypeId;
    @Column(name = "growth_stage_id")
    private UUID growthStageId;
    @Column(name = "min_interval_hours")
    private Integer minIntervalHours;
    @Column(name = "max_wind_speed_ms", precision = 4, scale = 1)
    private BigDecimal maxWindSpeedMs;
    @Column(name = "max_rain_probability_pct")
    private Short maxRainProbabilityPct;
    @Column(name = "max_temperature_c", precision = 4, scale = 1)
    private BigDecimal maxTemperatureC;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private AgronomySeverity severity;
    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;
    @Column(columnDefinition = "TEXT")
    private String recommendation;
    @Column(name = "knowledge_article_id")
    private UUID knowledgeArticleId;
    @Column(name = "is_active", nullable = false)
    private boolean active = true;
    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected AgronomyRule() { }

    public AgronomyRule(String ruleCode, String name, AgronomyRuleType ruleType, UUID serviceId,
                        AgronomySeverity severity, String message, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.ruleCode = ruleCode;
        this.name = name;
        this.ruleType = ruleType;
        this.serviceId = serviceId;
        this.severity = severity;
        this.message = message;
        this.createdBy = createdBy;
        this.active = true;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getRuleCode() { return ruleCode; }
    public String getName() { return name; }
    public AgronomyRuleType getRuleType() { return ruleType; }
    public UUID getServiceId() { return serviceId; }
    public UUID getRelatedServiceId() { return relatedServiceId; }
    public UUID getCropTypeId() { return cropTypeId; }
    public UUID getGrowthStageId() { return growthStageId; }
    public Integer getMinIntervalHours() { return minIntervalHours; }
    public BigDecimal getMaxWindSpeedMs() { return maxWindSpeedMs; }
    public Short getMaxRainProbabilityPct() { return maxRainProbabilityPct; }
    public BigDecimal getMaxTemperatureC() { return maxTemperatureC; }
    public AgronomySeverity getSeverity() { return severity; }
    public String getMessage() { return message; }
    public String getRecommendation() { return recommendation; }
    public UUID getKnowledgeArticleId() { return knowledgeArticleId; }
    public boolean isActive() { return active; }
    public UUID getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
