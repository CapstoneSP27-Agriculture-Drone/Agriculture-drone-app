package com.droneapp.module.admin.service;

import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.shared.config.BootstrapAdminProperties;
import com.droneapp.shared.config.SupabaseProperties;
import com.droneapp.shared.util.PhoneNumbers;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Tự động khởi tạo hoặc nâng quyền tài khoản Quản lý (ADMIN) đầu tiên từ biến môi trường
 * BOOTSTRAP_ADMIN_PHONE và BOOTSTRAP_ADMIN_NAME khi triển khai hệ thống.
 */
@Component
public class AdminBootstrap implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);
    private static final Duration HTTP_TIMEOUT = Duration.ofSeconds(10);

    private final BootstrapAdminProperties properties;
    private final SupabaseProperties supabase;
    private final UserRepository users;
    private final ObjectMapper json;
    private final Clock clock;
    private final HttpClient http;

    public AdminBootstrap(BootstrapAdminProperties properties,
                          SupabaseProperties supabase,
                          UserRepository users,
                          ObjectMapper json,
                          Clock clock) {
        this.properties = properties;
        this.supabase = supabase;
        this.users = users;
        this.json = json;
        this.clock = clock;
        this.http = HttpClient.newBuilder().connectTimeout(HTTP_TIMEOUT).build();
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (properties.phone() == null || properties.phone().isBlank()) {
            return;
        }
        String adminName = resolveBootstrapName(properties.fullName());
        Instant now = clock.instant();

        for (String rawPhone : properties.phone().split(",")) {
            if (rawPhone == null || rawPhone.isBlank()) {
                continue;
            }
            String phone = PhoneNumbers.toE164(rawPhone.strip());
            // Only accounts that are already ADMIN are matched by phone: farmers and pilots type their own
            // unverified number, so a matching phone must never promote them. Others go through Supabase below.
            Optional<User> existing = users.findByPhoneAndRoleAndDeletedAtIsNull(phone, Role.ADMIN);
            if (existing.isPresent()) {
                promoteExistingUser(existing.get(), adminName, phone, now);
                continue;
            }

            if (supabase.hasUrl() && !supabase.serviceRoleKey().isEmpty()) {
                provisionViaSupabaseAdmin(phone, adminName, now);
            } else {
                log.info("Bootstrap: waiting for first OTP login of {} (set SUPABASE_SERVICE_ROLE_KEY to pre-create on deploy)", phone);
            }
        }
    }

    private void promoteExistingUser(User user, String adminName, String phone, Instant now) {
        boolean changed = false;
        if (user.getRole() != Role.ADMIN) {
            user.changeRole(Role.ADMIN);
            changed = true;
        }
        if (user.getFullName() == null || user.getFullName().isBlank()) {
            user.rename(adminName);
            changed = true;
        }
        if (!user.isKycApproved()) {
            user.approveKyc(user, "Bootstrap Admin", now);
            changed = true;
        }
        if (changed) {
            users.saveAndFlush(user);
            log.info("Bootstrap: configured initial ADMIN account phone={} name={}", phone, user.getFullName());
        }
    }

    private void provisionViaSupabaseAdmin(String phone, String adminName, Instant now) {
        resolveOrCreateSupabaseAuthUserId(phone, adminName).ifPresent(supabaseUserId -> {
            Optional<User> byId = users.findById(Objects.requireNonNull(supabaseUserId));
            if (byId.isPresent()) {
                promoteExistingUser(byId.get(), adminName, phone, now);
                return;
            }
            User created = new User(supabaseUserId, Role.ADMIN, adminName, phone, null, now);
            created.approveKyc(created, "Bootstrap Admin", now);
            users.saveAndFlush(created);
            log.info("Bootstrap: pre-created initial ADMIN account id={} phone={} name={}",
                    supabaseUserId, phone, adminName);
        });
    }

    private Optional<UUID> resolveOrCreateSupabaseAuthUserId(String phone, String adminName) {
        try {
            String body = json.writeValueAsString(Map.of(
                    "phone", phone,
                    "phone_confirm", true,
                    "user_metadata", Map.of("full_name", adminName)
            ));
            HttpRequest createReq = HttpRequest.newBuilder(URI.create(supabase.url() + "/auth/v1/admin/users"))
                    .timeout(HTTP_TIMEOUT)
                    .header("apikey", supabase.serviceRoleKey())
                    .header("Authorization", "Bearer " + supabase.serviceRoleKey())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();

            HttpResponse<String> createRes = http.send(createReq, HttpResponse.BodyHandlers.ofString());
            if (createRes.statusCode() / 100 == 2) {
                JsonNode node = json.readTree(createRes.body());
                String idStr = node.path("id").asText("");
                if (!idStr.isEmpty()) {
                    return Optional.of(UUID.fromString(idStr));
                }
            }

            // Nếu SĐT đã tồn tại sẵn bên auth.users (422), truy vấn danh sách để lấy đúng UUID đồng bộ sang app_users.
            if (createRes.statusCode() == 422 || createRes.statusCode() == 409) {
                return findExistingSupabaseUserIdByPhone(phone);
            }

            log.warn("Bootstrap: Supabase Admin API returned status={} when creating admin {}",
                    createRes.statusCode(), phone);
        } catch (IOException | IllegalArgumentException ex) {
            log.warn("Bootstrap: could not contact Supabase Admin API to pre-create {}: {}", phone, ex.getMessage());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
        return Optional.empty();
    }

    private Optional<UUID> findExistingSupabaseUserIdByPhone(String e164Phone) throws IOException, InterruptedException {
        String digitsOnly = e164Phone.startsWith("+") ? e164Phone.substring(1) : e164Phone;
        HttpRequest listReq = HttpRequest.newBuilder(URI.create(supabase.url() + "/auth/v1/admin/users?per_page=200"))
                .timeout(HTTP_TIMEOUT)
                .header("apikey", supabase.serviceRoleKey())
                .header("Authorization", "Bearer " + supabase.serviceRoleKey())
                .GET()
                .build();

        HttpResponse<String> listRes = http.send(listReq, HttpResponse.BodyHandlers.ofString());
        if (listRes.statusCode() / 100 != 2) {
            return Optional.empty();
        }
        JsonNode usersArr = json.readTree(listRes.body()).path("users");
        if (usersArr.isArray()) {
            for (JsonNode u : usersArr) {
                String candidatePhone = u.path("phone").asText("");
                if (candidatePhone.equals(e164Phone) || candidatePhone.equals(digitsOnly)) {
                    String idStr = u.path("id").asText("");
                    if (!idStr.isEmpty()) {
                        return Optional.of(UUID.fromString(idStr));
                    }
                }
            }
        }
        return Optional.empty();
    }

    public static String resolveBootstrapName(String configuredName) {
        return (configuredName == null || configuredName.isBlank())
                ? "AgriDrone Admin"
                : configuredName.strip();
    }
}
