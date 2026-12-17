package com.droneapp.module.partner.entity;

import com.droneapp.module.partner.enums.Availability;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.enums.VerificationStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "partner_profiles")
public class PartnerProfile {
    @Id
    @Column(name = "user_id")
    private UUID userId;
    @Enumerated(EnumType.STRING)
    @Column(name = "partner_type", nullable = false, length = 15)
    private PartnerType partnerType;
    @Column(name = "display_name", nullable = false, length = 150)
    private String displayName;
    @Column(name = "business_name", length = 200)
    private String businessName;
    @Column(name = "tax_code", length = 20)
    private String taxCode;
    @Column(name = "business_license_no", length = 50)
    private String businessLicenseNo;
    @Column(name = "representative_name", length = 100)
    private String representativeName;
    @Column(name = "contact_phone", nullable = false, length = 20)
    private String contactPhone;
    @Column(name = "contact_email", length = 254)
    private String contactEmail;
    @Column(columnDefinition = "TEXT")
    private String bio;
    @Column(name = "area_code", length = 10)
    private String areaCode;
    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;
    @Column(name = "base_lat")
    private Double baseLat;
    @Column(name = "base_lng")
    private Double baseLng;
    @Column(name = "service_radius_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal serviceRadiusKm = BigDecimal.valueOf(20);
    @Column(name = "current_lat")
    private Double currentLat;
    @Column(name = "current_lng")
    private Double currentLng;
    @Column(name = "location_updated_at")
    private Instant locationUpdatedAt;
    @Enumerated(EnumType.STRING)
    @Column(name = "verification_status", nullable = false, length = 10)
    private VerificationStatus verificationStatus = VerificationStatus.PENDING;
    @Column(name = "verification_note", columnDefinition = "TEXT")
    private String verificationNote;
    @Column(name = "verified_by")
    private UUID verifiedBy;
    @Column(name = "verified_at")
    private Instant verifiedAt;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Availability availability = Availability.OFFLINE;
    @Enumerated(EnumType.STRING)
    @Column(name = "operational_status", nullable = false, length = 20)
    private OperationalStatus operationalStatus = OperationalStatus.ACTIVE;
    @Column(name = "operational_status_until")
    private Instant operationalStatusUntil;
    @Column(name = "rating_avg", nullable = false, precision = 3, scale = 2)
    private BigDecimal ratingAvg = BigDecimal.ZERO;
    @Column(name = "rating_count", nullable = false)
    private int ratingCount;
    @Column(name = "completed_order_count", nullable = false)
    private int completedOrderCount;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;
    @Version
    @Column(nullable = false)
    private long version;

    protected PartnerProfile() { }

    public PartnerProfile(UUID userId, PartnerType partnerType, String displayName, String contactPhone, Instant now) {
        this.userId = userId;
        this.partnerType = partnerType;
        this.displayName = displayName;
        this.contactPhone = contactPhone;
        this.verificationStatus = VerificationStatus.PENDING;
        this.availability = Availability.OFFLINE;
        this.operationalStatus = OperationalStatus.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getUserId() { return userId; }
    public PartnerType getPartnerType() { return partnerType; }
    public String getDisplayName() { return displayName; }
    public String getBusinessName() { return businessName; }
    public String getTaxCode() { return taxCode; }
    public String getBusinessLicenseNo() { return businessLicenseNo; }
    public String getRepresentativeName() { return representativeName; }
    public String getContactPhone() { return contactPhone; }
    public String getContactEmail() { return contactEmail; }
    public String getBio() { return bio; }
    public String getAreaCode() { return areaCode; }
    public String getAddressText() { return addressText; }
    public Double getBaseLat() { return baseLat; }
    public Double getBaseLng() { return baseLng; }
    public BigDecimal getServiceRadiusKm() { return serviceRadiusKm; }
    public Double getCurrentLat() { return currentLat; }
    public Double getCurrentLng() { return currentLng; }
    public Instant getLocationUpdatedAt() { return locationUpdatedAt; }
    public VerificationStatus getVerificationStatus() { return verificationStatus; }
    public String getVerificationNote() { return verificationNote; }
    public UUID getVerifiedBy() { return verifiedBy; }
    public Instant getVerifiedAt() { return verifiedAt; }
    public Availability getAvailability() { return availability; }
    public OperationalStatus getOperationalStatus() { return operationalStatus; }
    public Instant getOperationalStatusUntil() { return operationalStatusUntil; }
    public BigDecimal getRatingAvg() { return ratingAvg; }
    public int getRatingCount() { return ratingCount; }
    public int getCompletedOrderCount() { return completedOrderCount; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public long getVersion() { return version; }
}
