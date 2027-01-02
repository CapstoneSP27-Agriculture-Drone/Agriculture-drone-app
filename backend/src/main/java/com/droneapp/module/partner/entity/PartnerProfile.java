package com.droneapp.module.partner.entity;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.partner.enums.Availability;
import com.droneapp.module.partner.enums.OperationalStatus;
import com.droneapp.module.partner.enums.PartnerType;
import com.droneapp.module.partner.enums.VerificationStatus;
import com.droneapp.module.partner.enums.WalletStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "partner_profiles")
public class PartnerProfile {
    @Id
    @Column(name = "user_id")
    private UUID userId;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId
    @JoinColumn(name = "user_id")
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(name = "partner_type", nullable = false, length = 10)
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

    @Column(name = "date_of_birth")
    private LocalDate dateOfBirth;

    @Column(columnDefinition = "TEXT")
    private String bio;

    @Column(length = 100)
    private String province;

    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;

    @Column(name = "base_lat")
    private Double baseLat;

    @Column(name = "base_lng")
    private Double baseLng;

    @Column(name = "service_radius_km", nullable = false, precision = 6, scale = 2)
    private BigDecimal serviceRadiusKm = BigDecimal.valueOf(20);

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "service_area_geojson", columnDefinition = "jsonb")
    private String serviceAreaGeojson;

    @Column(name = "current_lat")
    private Double currentLat;

    @Column(name = "current_lng")
    private Double currentLng;

    @Column(name = "location_updated_at")
    private Instant locationUpdatedAt;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String schedule = "{\"weekly\":[],\"time_off\":[]}";

    @Enumerated(EnumType.STRING)
    @Column(name = "verification_status", nullable = false, length = 10)
    private VerificationStatus verificationStatus = VerificationStatus.PENDING;

    @Column(name = "verification_note", columnDefinition = "TEXT")
    private String verificationNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "verified_by")
    private User verifiedBy;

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

    @Column(name = "violation_count", nullable = false)
    private int violationCount;

    @Column(name = "booking_suspended_until")
    private Instant bookingSuspendedUntil;

    @Column(name = "commission_rate_override", precision = 5, scale = 4)
    private BigDecimal commissionRateOverride;

    @Column(name = "wallet_balance", nullable = false, precision = 14, scale = 0)
    private BigDecimal walletBalance = BigDecimal.ZERO;

    @Enumerated(EnumType.STRING)
    @Column(name = "wallet_status", nullable = false, length = 10)
    private WalletStatus walletStatus = WalletStatus.ACTIVE;

    @Column(name = "bank_code", length = 20)
    private String bankCode;

    @Column(name = "bank_name", length = 100)
    private String bankName;

    @Column(name = "bank_account_number", length = 30)
    private String bankAccountNumber;

    @Column(name = "bank_account_holder", length = 100)
    private String bankAccountHolder;

    @Column(name = "bank_verified_at")
    private Instant bankVerifiedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Version
    @Column(nullable = false)
    private Long version;

    protected PartnerProfile() { }

    public PartnerProfile(User user, PartnerType partnerType, String displayName, String contactPhone, Instant now) {
        this.user = user;
        this.userId = user.getId();
        this.partnerType = partnerType;
        this.displayName = displayName.strip();
        this.contactPhone = contactPhone.strip();
        this.verificationStatus = VerificationStatus.PENDING;
        this.availability = Availability.OFFLINE;
        this.operationalStatus = OperationalStatus.ACTIVE;
        this.walletStatus = WalletStatus.ACTIVE;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void submitFlightProfile(String displayName, String contactPhone, LocalDate dateOfBirth,
                                    Double baseLat, Double baseLng, BigDecimal serviceRadiusKm,
                                    String serviceAreaGeojson, String province, String addressText, Instant now) {
        this.displayName = displayName.strip();
        this.contactPhone = contactPhone.strip();
        this.dateOfBirth = dateOfBirth;
        this.baseLat = baseLat;
        this.baseLng = baseLng;
        this.serviceRadiusKm = serviceRadiusKm;
        this.serviceAreaGeojson = normalize(serviceAreaGeojson);
        this.province = normalize(province);
        this.addressText = normalize(addressText);
        this.verificationStatus = VerificationStatus.PENDING;
        this.verificationNote = null;
        this.verifiedBy = null;
        this.verifiedAt = null;
        this.updatedAt = now;
    }

    public void approve(User admin, String note, Instant now) {
        this.verificationStatus = VerificationStatus.APPROVED;
        this.operationalStatus = OperationalStatus.ACTIVE;
        this.verificationNote = normalize(note);
        this.verifiedBy = admin;
        this.verifiedAt = now;
        this.updatedAt = now;
    }

    public void reject(User admin, String reason, Instant now) {
        this.verificationStatus = VerificationStatus.REJECTED;
        this.verificationNote = normalize(reason);
        this.verifiedBy = admin;
        this.verifiedAt = now;
        this.updatedAt = now;
    }

    public void suspend(String reason, Instant now) {
        this.operationalStatus = OperationalStatus.SUSPENDED;
        if (reason != null && !reason.isBlank()) {
            this.verificationNote = reason.strip();
        }
        this.updatedAt = now;
    }

    public void reactivate(String note, Instant now) {
        this.operationalStatus = OperationalStatus.ACTIVE;
        if (note != null && !note.isBlank()) {
            this.verificationNote = note.strip();
        }
        this.updatedAt = now;
    }

    public void incrementViolationCount(Instant now) {
        this.violationCount += 1;
        // #9: Đủ 3 vi phạm -> tự động khóa nhận đơn mới 30 ngày
        if (this.violationCount >= 3) {
            Instant until = now.plusSeconds(30L * 24 * 3600);
            if (this.bookingSuspendedUntil == null || this.bookingSuspendedUntil.isBefore(until)) {
                this.bookingSuspendedUntil = until;
            }
        }
        this.updatedAt = now;
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    public void recordViolation(long violationsInLast90Days, Instant now) {
        this.violationCount = this.violationCount + 1;
        if (violationsInLast90Days >= 3) {
            Instant until = now.plusSeconds(30L * 24 * 3600);
            if (this.bookingSuspendedUntil == null || this.bookingSuspendedUntil.isBefore(until)) {
                this.bookingSuspendedUntil = until;
            }
        }
        this.updatedAt = now;
    }

    public boolean isBookingSuspended(Instant now) {
        return this.bookingSuspendedUntil != null && this.bookingSuspendedUntil.isAfter(now);
    }

    public void creditWallet(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        BigDecimal current = this.walletBalance == null ? BigDecimal.ZERO : this.walletBalance;
        this.walletBalance = current.add(amount);
        this.updatedAt = now;
    }

    public void debitWallet(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        BigDecimal current = this.walletBalance == null ? BigDecimal.ZERO : this.walletBalance;
        if (current.compareTo(amount) < 0) {
            throw new com.droneapp.shared.exception.ApiException(
                    org.springframework.http.HttpStatus.CONFLICT,
                    "INSUFFICIENT_WALLET_BALANCE",
                    "Số dư khả dụng trong ví không đủ.");
        }
        this.walletBalance = current.subtract(amount);
        this.updatedAt = now;
    }

    public void updateBankAccount(String bankCode, String bankName, String accountNumber,
                                  String accountHolder, Instant now) {
        this.bankCode = normalize(bankCode);
        this.bankName = normalize(bankName);
        this.bankAccountNumber = normalize(accountNumber);
        this.bankAccountHolder = normalize(accountHolder);
        this.updatedAt = now;
    }

    public Instant getBookingSuspendedUntil() { return bookingSuspendedUntil; }

    public UUID getUserId() { return userId; }
    public User getUser() { return user; }
    public PartnerType getPartnerType() { return partnerType; }
    public String getDisplayName() { return displayName; }
    public String getBusinessName() { return businessName; }
    public String getTaxCode() { return taxCode; }
    public String getBusinessLicenseNo() { return businessLicenseNo; }
    public String getRepresentativeName() { return representativeName; }
    public String getContactPhone() { return contactPhone; }
    public String getContactEmail() { return contactEmail; }
    public LocalDate getDateOfBirth() { return dateOfBirth; }
    public String getBio() { return bio; }
    public String getProvince() { return province; }
    public String getAddressText() { return addressText; }
    public Double getBaseLat() { return baseLat; }
    public Double getBaseLng() { return baseLng; }
    public BigDecimal getServiceRadiusKm() { return serviceRadiusKm; }
    public String getServiceAreaGeojson() { return serviceAreaGeojson; }
    public Double getCurrentLat() { return currentLat; }
    public Double getCurrentLng() { return currentLng; }
    public Instant getLocationUpdatedAt() { return locationUpdatedAt; }
    public String getSchedule() { return schedule; }
    public VerificationStatus getVerificationStatus() { return verificationStatus; }
    public String getVerificationNote() { return verificationNote; }
    public User getVerifiedBy() { return verifiedBy; }
    public Instant getVerifiedAt() { return verifiedAt; }
    public Availability getAvailability() { return availability; }
    public OperationalStatus getOperationalStatus() { return operationalStatus; }
    public Instant getOperationalStatusUntil() { return operationalStatusUntil; }
    public BigDecimal getRatingAvg() { return ratingAvg; }
    public int getRatingCount() { return ratingCount; }
    public int getCompletedOrderCount() { return completedOrderCount; }
    public int getViolationCount() { return violationCount; }
    public BigDecimal getCommissionRateOverride() { return commissionRateOverride; }
    public BigDecimal getWalletBalance() { return walletBalance; }
    public WalletStatus getWalletStatus() { return walletStatus; }
    public String getBankCode() { return bankCode; }
    public String getBankName() { return bankName; }
    public String getBankAccountNumber() { return bankAccountNumber; }
    public String getBankAccountHolder() { return bankAccountHolder; }
    public Instant getBankVerifiedAt() { return bankVerifiedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public Long getVersion() { return version; }
}
