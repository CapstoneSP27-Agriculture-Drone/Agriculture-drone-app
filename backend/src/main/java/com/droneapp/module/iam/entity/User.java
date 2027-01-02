package com.droneapp.module.iam.entity;

import com.droneapp.module.iam.enums.AccountStatus;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.partner.entity.PartnerProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** app_users — ID comes directly from Supabase auth.users.id (no @GeneratedValue). */
@Entity
@Table(name = "app_users")
public class User {
    @Id
    private UUID id;

    @Column(name = "full_name", length = 100)
    private String fullName;

    @Column(length = 20)
    private String phone;

    @Column(length = 254)
    private String email;

    @Column(name = "avatar_url", columnDefinition = "TEXT")
    private String avatarUrl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Role role;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "partner_id")
    private PartnerProfile partner;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private AccountStatus status = AccountStatus.ACTIVE;

    @Column(name = "locked_reason", columnDefinition = "TEXT")
    private String lockedReason;

    @Column(length = 100)
    private String province;

    @Column(name = "address_text", columnDefinition = "TEXT")
    private String addressText;

    @Column(name = "expo_push_token", columnDefinition = "TEXT")
    private String expoPushToken;

    @Enumerated(EnumType.STRING)
    @Column(name = "kyc_status", nullable = false, length = 15)
    private KycStatus kycStatus = KycStatus.UNSUBMITTED;

    @Column(name = "kyc_id_number", length = 20)
    private String kycIdNumber;

    @Column(name = "kyc_front_key", columnDefinition = "TEXT")
    private String kycFrontKey;

    @Column(name = "kyc_back_key", columnDefinition = "TEXT")
    private String kycBackKey;

    @Column(name = "kyc_selfie_key", columnDefinition = "TEXT")
    private String kycSelfieKey;

    @Column(name = "kyc_note", columnDefinition = "TEXT")
    private String kycNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "kyc_reviewed_by")
    private User kycReviewedBy;

    @Column(name = "kyc_reviewed_at")
    private Instant kycReviewedAt;

    @Column(name = "kyc_face_attempts", nullable = false)
    private int kycFaceAttempts = 0;

    @Column(name = "kyc_last_failed_selfie_key", columnDefinition = "TEXT")
    private String kycLastFailedSelfieKey;

    @Column(name = "kyc_last_failed_front_key", columnDefinition = "TEXT")
    private String kycLastFailedFrontKey;

    @Column(name = "kyc_last_face_similarity", precision = 5, scale = 2)
    private BigDecimal kycLastFaceSimilarity;

    @Column(name = "kyc_date_of_birth")
    private LocalDate kycDateOfBirth;

    @Column(name = "wallet_balance", nullable = false, precision = 14, scale = 0)
    private BigDecimal walletBalance = BigDecimal.ZERO;

    @Column(name = "order_booking_locked", nullable = false)
    private boolean orderBookingLocked = false;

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
    private Long version;

    protected User() { }

    public User(UUID supabaseUserId, Role role, String fullName, String phone, String email, Instant now) {
        this.id = supabaseUserId;
        this.role = role;
        this.fullName = normalize(fullName);
        this.phone = normalize(phone);
        this.email = normalize(email);
        this.status = AccountStatus.ACTIVE;
        this.kycStatus = KycStatus.UNSUBMITTED;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public boolean isActive() { return status == AccountStatus.ACTIVE && deletedAt == null; }
    public boolean isKycApproved() { return kycStatus == KycStatus.APPROVED; }
    public void recordLogin(Instant now) { this.lastLoginAt = now; this.updatedAt = now; }
    public void rename(String fullName) { this.fullName = normalize(fullName); }
    public void updateProfile(String fullName, String phone, String email,
                              String avatarUrl, String province, String addressText, Instant now) {
        this.fullName = normalize(fullName);
        this.phone = normalize(phone);
        this.email = normalize(email);
        this.avatarUrl = normalize(avatarUrl);
        this.province = normalize(province);
        this.addressText = normalize(addressText);
        this.updatedAt = now;
    }
    public void updatePhone(String phone, Instant now) {
        this.phone = normalize(phone);
        this.updatedAt = now;
    }
    public void submitKyc(String fullName, String idNumber, String frontKey, String backKey, String selfieKey, Instant now) {
        recordKycSubmissionDraft(fullName, idNumber, frontKey, backKey, selfieKey, null, now);
        this.kycStatus = KycStatus.PENDING;
        this.kycNote = null;
        this.kycReviewedBy = null;
        this.kycReviewedAt = null;
    }

    public void recordKycSubmissionDraft(String fullName, String idNumber, String frontKey,
                                         String backKey, String selfieKey, LocalDate dateOfBirth, Instant now) {
        if (fullName != null && !fullName.isBlank()) {
            this.fullName = fullName.strip();
        }
        this.kycIdNumber = idNumber.strip();
        this.kycFrontKey = frontKey.strip();
        this.kycBackKey = backKey.strip();
        this.kycSelfieKey = selfieKey.strip();
        if (dateOfBirth != null) {
            this.kycDateOfBirth = dateOfBirth;
        }
        this.updatedAt = now;
    }

    public void markPendingManualReview(String note, Instant now) {
        this.kycStatus = KycStatus.PENDING;
        this.kycNote = normalize(note);
        this.kycReviewedBy = null;
        this.kycReviewedAt = null;
        this.updatedAt = now;
    }

    /**
     * Records a failed face-verification attempt.
     * Keeps status as RETRY_REQUIRED for attempts below maxAttempts;
     * escalates to PENDING (Admin manual review queue) once maxAttempts is reached.
     *
     * @return true if escalated to manual review (PENDING), false if user can still retry.
     */
    public boolean recordFaceVerifyFailure(int maxAttempts, String frontKey, String selfieKey,
                                           double similarity, String reason, Instant now) {
        this.kycFaceAttempts += 1;
        this.kycLastFailedFrontKey = normalize(frontKey);
        this.kycLastFailedSelfieKey = normalize(selfieKey);
        this.kycLastFaceSimilarity = BigDecimal.valueOf(similarity).setScale(2, RoundingMode.HALF_UP);
        this.kycReviewedBy = null;
        this.kycReviewedAt = null;
        this.updatedAt = now;

        String cleanReason = normalize(reason);
        if (this.kycFaceAttempts >= maxAttempts) {
            this.kycStatus = KycStatus.PENDING;
            this.kycNote = String.format(java.util.Locale.US,
                    "Đã thử xác thực khuôn mặt %d/%d lần chưa khớp (lần cuối %.1f%%). Hồ sơ đã được chuyển Quản trị viên duyệt thủ công.%s",
                    this.kycFaceAttempts, maxAttempts, similarity,
                    cleanReason == null ? "" : " Lý do: " + cleanReason);
            return true;
        }

        int remaining = maxAttempts - this.kycFaceAttempts;
        this.kycStatus = KycStatus.RETRY_REQUIRED;
        this.kycNote = String.format(java.util.Locale.US,
                "Xác thực khuôn mặt chưa khớp (%.1f%%). Bạn còn %d lần thử.%s",
                similarity, remaining,
                cleanReason == null ? "" : " " + cleanReason);
        return false;
    }

    public void approveKyc(User admin, String note, Instant now) {
        this.kycStatus = KycStatus.APPROVED;
        this.kycNote = normalize(note);
        this.kycReviewedBy = admin;
        this.kycReviewedAt = now;
        this.kycFaceAttempts = 0;
        this.kycLastFailedFrontKey = null;
        this.kycLastFailedSelfieKey = null;
        this.updatedAt = now;
    }

    public void rejectKyc(User admin, String reason, Instant now) {
        this.kycStatus = KycStatus.REJECTED;
        this.kycNote = normalize(reason);
        this.kycReviewedBy = admin;
        this.kycReviewedAt = now;
        this.kycFaceAttempts = 0;
        this.kycLastFailedFrontKey = null;
        this.kycLastFailedSelfieKey = null;
        this.updatedAt = now;
    }
    public void updateExpoPushToken(String token, Instant now) { this.expoPushToken = normalize(token); this.updatedAt = now; }
    public void changeRole(Role role) { this.role = role; }
    public void assignPartner(PartnerProfile partner) { this.partner = partner; }
    public void changeStatus(AccountStatus status) { this.status = status; }
    public void lock(String reason, Instant now) { this.status = AccountStatus.LOCKED; this.lockedReason = reason; this.updatedAt = now; }
    public void softDelete(Instant now) { this.deletedAt = now; this.updatedAt = now; }

    public BigDecimal getWalletBalance() { return walletBalance == null ? BigDecimal.ZERO : walletBalance; }
    public boolean isOrderBookingLocked() { return orderBookingLocked; }

    public void creditWallet(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return;
        this.walletBalance = getWalletBalance().add(amount);
        this.updatedAt = now;
    }

    public BigDecimal debitWalletUpTo(BigDecimal amount, Instant now) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return BigDecimal.ZERO;
        BigDecimal current = getWalletBalance();
        BigDecimal deducted = current.min(amount);
        if (deducted.compareTo(BigDecimal.ZERO) > 0) {
            this.walletBalance = current.subtract(deducted);
            this.updatedAt = now;
        }
        return deducted;
    }

    public void lockOrderBooking(Instant now) {
        this.orderBookingLocked = true;
        this.updatedAt = now;
    }

    public void unlockOrderBooking(Instant now) {
        this.orderBookingLocked = false;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getFullName() { return fullName; }
    public String getPhone() { return phone; }
    public String getEmail() { return email; }
    public String getAvatarUrl() { return avatarUrl; }
    public Role getRole() { return role; }
    public PartnerProfile getPartner() { return partner; }
    public AccountStatus getStatus() { return status; }
    public String getLockedReason() { return lockedReason; }
    public String getProvince() { return province; }
    public String getAddressText() { return addressText; }
    public String getExpoPushToken() { return expoPushToken; }
    public KycStatus getKycStatus() { return kycStatus; }
    public String getKycIdNumber() { return kycIdNumber; }
    public String getKycFrontKey() { return kycFrontKey; }
    public String getKycBackKey() { return kycBackKey; }
    public String getKycSelfieKey() { return kycSelfieKey; }
    public String getKycNote() { return kycNote; }
    public User getKycReviewedBy() { return kycReviewedBy; }
    public Instant getKycReviewedAt() { return kycReviewedAt; }
    public int getKycFaceAttempts() { return kycFaceAttempts; }
    public String getKycLastFailedSelfieKey() { return kycLastFailedSelfieKey; }
    public String getKycLastFailedFrontKey() { return kycLastFailedFrontKey; }
    public BigDecimal getKycLastFaceSimilarity() { return kycLastFaceSimilarity; }
    public LocalDate getKycDateOfBirth() { return kycDateOfBirth; }
    public Instant getLastLoginAt() { return lastLoginAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public Long getVersion() { return version; }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
