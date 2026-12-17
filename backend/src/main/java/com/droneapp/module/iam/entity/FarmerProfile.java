package com.droneapp.module.iam.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "farmer_profiles")
public class FarmerProfile {
    @Id
    @Column(name = "user_id")
    private UUID userId;
    @Column(name = "area_code", length = 10)
    private String areaCode;
    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;
    @Column(name = "farming_experience_years")
    private Short farmingExperienceYears;
    @Column(name = "cooperative_name", length = 150)
    private String cooperativeName;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected FarmerProfile() { }

    public FarmerProfile(UUID userId, Instant now) {
        this.userId = userId;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void updateDetails(String areaCode, String addressText, Short farmingExperienceYears,
                              String cooperativeName, Instant now) {
        this.areaCode = areaCode;
        this.addressText = addressText;
        this.farmingExperienceYears = farmingExperienceYears;
        this.cooperativeName = cooperativeName;
        this.updatedAt = now;
    }

    public UUID getUserId() { return userId; }
    public String getAreaCode() { return areaCode; }
    public String getAddressText() { return addressText; }
    public Short getFarmingExperienceYears() { return farmingExperienceYears; }
    public String getCooperativeName() { return cooperativeName; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
