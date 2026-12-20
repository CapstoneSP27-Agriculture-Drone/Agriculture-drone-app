package com.droneapp.module.catalog.entity;

import com.droneapp.module.catalog.enums.AgronomyRuleType;
import com.droneapp.module.catalog.enums.AgronomySeverity;
import com.droneapp.module.iam.entity.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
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

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "service_id", nullable = false)
    private ServiceCatalog service;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "related_service_id")
    private ServiceCatalog relatedService;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "crop_type_id")
    private CropType cropType;

    @Column(name = "growth_stage_code", length = 40)
    private String growthStageCode;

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

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "knowledge_article_id")
    private KnowledgeArticle knowledgeArticle;

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected AgronomyRule() { }

    public AgronomyRule(String ruleCode, String name, AgronomyRuleType ruleType, ServiceCatalog service,
                        AgronomySeverity severity, String message, User createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.ruleCode = ruleCode;
        this.name = name;
        this.ruleType = ruleType;
        this.service = service;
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
    public ServiceCatalog getService() { return service; }
    public ServiceCatalog getRelatedService() { return relatedService; }
    public CropType getCropType() { return cropType; }
    public String getGrowthStageCode() { return growthStageCode; }
    public Integer getMinIntervalHours() { return minIntervalHours; }
    public BigDecimal getMaxWindSpeedMs() { return maxWindSpeedMs; }
    public Short getMaxRainProbabilityPct() { return maxRainProbabilityPct; }
    public BigDecimal getMaxTemperatureC() { return maxTemperatureC; }
    public AgronomySeverity getSeverity() { return severity; }
    public String getMessage() { return message; }
    public String getRecommendation() { return recommendation; }
    public KnowledgeArticle getKnowledgeArticle() { return knowledgeArticle; }
    public boolean isActive() { return active; }
    public User getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
