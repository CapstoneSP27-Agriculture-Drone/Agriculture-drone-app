package com.droneapp.module.iam.service;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.KycStatus;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.shared.config.BootstrapAdminProperties;
import com.droneapp.shared.util.PhoneNumbers;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Tự động đồng bộ / tạo bản ghi app_users ngay lần đầu tiên một người dùng đăng nhập qua Supabase Auth (OTP Email / SĐT).
 */
@Service
public class JwtUserProvisioningService {
    private final UserRepository users;
    private final BootstrapAdminProperties bootstrapAdmin;
    private final Clock clock;

    public JwtUserProvisioningService(UserRepository users,
                                      BootstrapAdminProperties bootstrapAdmin,
                                      Clock clock) {
        this.users = users;
        this.bootstrapAdmin = bootstrapAdmin;
        this.clock = clock;
    }

    @Transactional
    public User resolveOrProvision(UUID userId, Jwt jwt) {
        UUID id = Objects.requireNonNull(userId);
        var existing = users.findById(id);
        if (existing.isPresent()) {
            return existing.get();
        }

        Instant now = clock.instant();
        String email = trimToNull(jwt.getClaimAsString("email"));
        String rawPhone = trimToNull(jwt.getClaimAsString("phone"));
        String normalizedPhone = normalizePhoneSafe(rawPhone);

        // The phone claim comes from Supabase, so it is verified; phones typed into forms never grant ADMIN
        Role role = isBootstrapAdminPhone(normalizedPhone)
                && !users.existsByPhoneAndRoleAndDeletedAtIsNull(normalizedPhone, Role.ADMIN)
                ? Role.ADMIN : extractSignupRole(jwt);

        // Tránh trùng unique index nếu SĐT (theo vai trò) hoặc email đã thuộc user khác
        if (normalizedPhone != null && users.existsByPhoneAndRoleAndDeletedAtIsNull(normalizedPhone, role)) {
            normalizedPhone = null;
        }
        if (email != null && users.findByEmailIgnoreCaseAndDeletedAtIsNull(email).isPresent()) {
            email = null;
        }
        // Đảm bảo thỏa mãn ck_app_users_contact (phone IS NOT NULL OR email IS NOT NULL)
        if (normalizedPhone == null && email == null) {
            email = id + "@auth.agridrone.local";
        }

        String fullName = extractFullName(jwt);
        if (role == Role.ADMIN && (fullName == null || fullName.isBlank()) && bootstrapAdmin != null) {
            String configuredName = bootstrapAdmin.fullName();
            if (configuredName != null && !configuredName.isBlank()) {
                fullName = configuredName.strip();
            }
        }

        KycStatus kycStatus = role == Role.ADMIN ? KycStatus.APPROVED : KycStatus.UNSUBMITTED;
        String kycNote = role == Role.ADMIN ? "Bootstrap Admin" : null;
        UUID kycReviewedBy = role == Role.ADMIN ? id : null;
        Instant kycReviewedAt = role == Role.ADMIN ? now : null;

        users.insertIfAbsent(
                id,
                fullName,
                normalizedPhone,
                email,
                role.name(),
                kycStatus.name(),
                kycNote,
                kycReviewedBy,
                kycReviewedAt,
                now
        );

        var provisioned = users.findById(id);
        if (provisioned.isPresent()) {
            return provisioned.get();
        }

        // Fallback if another concurrent user claimed the same email/phone unique index between check and insert
        String fallbackEmail = id + "@auth.agridrone.local";
        users.insertIfAbsent(
                id,
                fullName,
                null,
                fallbackEmail,
                role.name(),
                kycStatus.name(),
                kycNote,
                kycReviewedBy,
                kycReviewedAt,
                now
        );

        return users.findById(id)
                .orElseThrow(() -> new IllegalStateException("Failed to provision user " + id));
    }

    private boolean isBootstrapAdminPhone(String normalizedPhone) {
        if (normalizedPhone == null || bootstrapAdmin == null || bootstrapAdmin.phone() == null
                || bootstrapAdmin.phone().isBlank()) {
            return false;
        }
        String adminPhone = normalizePhoneSafe(bootstrapAdmin.phone());
        return adminPhone != null && adminPhone.equals(normalizedPhone);
    }

    private static Role extractSignupRole(Jwt jwt) {
        Object metaObj = jwt.getClaims().get("user_metadata");
        if (metaObj instanceof Map<?, ?> meta) {
            Object rawRole = meta.get("signup_role");
            if (rawRole instanceof String s && !s.isBlank()) {
                String normalized = s.strip().toUpperCase(java.util.Locale.ROOT);
                if ("PARTNER".equals(normalized) || "PILOT".equals(normalized)) {
                    return Role.PARTNER;
                }
            }
        }
        return Role.FARMER;
    }

    private static String extractFullName(Jwt jwt) {
        Object metaObj = jwt.getClaims().get("user_metadata");
        if (metaObj instanceof Map<?, ?> meta) {
            Object fn = meta.get("full_name");
            if (fn instanceof String s && !s.isBlank()) {
                return s.strip();
            }
            Object name = meta.get("name");
            if (name instanceof String s && !s.isBlank()) {
                return s.strip();
            }
        }
        return null;
    }

    private static String normalizePhoneSafe(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String cleaned = raw.strip();
        if (!cleaned.startsWith("+") && cleaned.matches("84[0-9]{8,10}")) {
            cleaned = "+" + cleaned;
        }
        try {
            return PhoneNumbers.toE164(cleaned);
        } catch (RuntimeException ex) {
            return cleaned.length() <= 20 ? cleaned : cleaned.substring(0, 20);
        }
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
