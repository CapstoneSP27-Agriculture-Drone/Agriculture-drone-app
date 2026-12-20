package com.droneapp.module.iam.entity;

import com.droneapp.module.iam.enums.SettingValueType;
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

@Entity
@Table(name = "system_settings")
public class SystemSetting {
    @Id
    @Column(length = 80)
    private String key;

    @Column(name = "value_text", nullable = false, columnDefinition = "TEXT")
    private String valueText;

    @Enumerated(EnumType.STRING)
    @Column(name = "value_type", nullable = false, length = 10)
    private SettingValueType valueType;

    @Column(length = 255)
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected SystemSetting() { }

    public SystemSetting(String key, String valueText, SettingValueType valueType, String description,
                         User updatedBy, Instant now) {
        this.key = key;
        this.valueText = valueText;
        this.valueType = valueType;
        this.description = description;
        this.updatedBy = updatedBy;
        this.updatedAt = now;
    }

    public void updateValue(String valueText, User updatedBy, Instant now) {
        this.valueText = valueText;
        this.updatedBy = updatedBy;
        this.updatedAt = now;
    }

    public String getKey() { return key; }
    public String getValueText() { return valueText; }
    public SettingValueType getValueType() { return valueType; }
    public String getDescription() { return description; }
    public User getUpdatedBy() { return updatedBy; }
    public Instant getUpdatedAt() { return updatedAt; }
}
