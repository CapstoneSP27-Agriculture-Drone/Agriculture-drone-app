package com.droneapp.module.iam.service;

import com.droneapp.module.iam.enums.Role;
import com.droneapp.shared.config.SupabaseProperties;
import com.droneapp.shared.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Calls Supabase Auth Admin API (/auth/v1/admin/users) using SUPABASE_SERVICE_ROLE_KEY
 * to create a confirmed email user during inline registration + KYC.
 */
@Service
public class SupabaseAdminAuthClient {
    private static final Logger log = LoggerFactory.getLogger(SupabaseAdminAuthClient.class);

    private final SupabaseProperties supabase;
    private final ObjectMapper json;
    private final HttpClient http;

    @Autowired
    public SupabaseAdminAuthClient(SupabaseProperties supabase, ObjectMapper json) {
        this(supabase, json, HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
    }

    public SupabaseAdminAuthClient(SupabaseProperties supabase, ObjectMapper json, HttpClient http) {
        this.supabase = supabase;
        this.json = json;
        this.http = http;
    }

    /**
     * @param hasActiveAccount tells whether a Supabase user id still belongs to an account in app_users;
     *                         such a user is never deleted, even when its stored email is wrong or missing
     */
    public UUID createConfirmedEmailUser(String email, Role role, Predicate<UUID> hasActiveAccount) {
        return createConfirmedEmailUser(email, role, hasActiveAccount, true);
    }

    /** #20: Rollback xóa user trên Supabase Auth nếu bước lưu storage/DB sau đó bị lỗi. */
    public void deleteUserById(UUID userId) {
        if (userId == null || !supabase.hasUrl() || supabase.serviceRoleKey().isEmpty()) {
            return;
        }
        try {
            URI delUri = URI.create(supabase.url() + "/auth/v1/admin/users/" + userId);
            HttpRequest delReq = HttpRequest.newBuilder(delUri)
                    .timeout(Duration.ofSeconds(10))
                    .header("Authorization", "Bearer " + supabase.serviceRoleKey())
                    .header("apikey", supabase.serviceRoleKey())
                    .DELETE()
                    .build();
            http.send(delReq, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        } catch (IOException ex) {
            log.warn("supabase.admin rollback-delete failed userId={} msg={}", userId, ex.getMessage());
        }
    }

    private UUID createConfirmedEmailUser(String email, Role role, Predicate<UUID> hasActiveAccount,
                                          boolean allowOrphanCleanup) {
        if (!supabase.hasUrl() || supabase.serviceRoleKey().isEmpty()) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "SUPABASE_ADMIN_NOT_CONFIGURED",
                    "Hệ thống chưa cấu hình SUPABASE_SERVICE_ROLE_KEY để tạo tài khoản.");
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("email", email);
        payload.put("email_confirm", true);
        payload.put("user_metadata", Map.of("signup_role", role.name()));

        String body;
        try {
            body = json.writeValueAsString(payload);
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "SERIALIZATION_ERROR",
                    "Không thể khởi tạo yêu cầu tạo tài khoản.");
        }

        URI uri = URI.create(supabase.url() + "/auth/v1/admin/users");
        HttpRequest req = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Bearer " + supabase.serviceRoleKey())
                .header("apikey", supabase.serviceRoleKey())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> resp;
        try {
            resp = http.send(req, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AUTH_SERVICE_INTERRUPTED",
                    "Kết nối máy chủ xác thực bị gián đoạn. Vui lòng thử lại.");
        } catch (IOException ex) {
            log.warn("supabase.admin create-user io-error email={} msg={}", email, ex.getMessage());
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AUTH_SERVICE_UNREACHABLE",
                    "Không thể kết nối máy chủ xác thực. Vui lòng thử lại sau.");
        }

        int status = resp.statusCode();
        String respBody = resp.body() == null ? "" : resp.body();

        if (status >= 200 && status < 300) {
            try {
                JsonNode node = json.readTree(respBody);
                String idStr = node.path("id").asText("");
                if (idStr.isBlank()) {
                    throw new ApiException(HttpStatus.BAD_GATEWAY, "AUTH_INVALID_RESPONSE",
                            "Máy chủ xác thực không trả về mã định danh người dùng.");
                }
                return UUID.fromString(idStr);
            } catch (IOException | IllegalArgumentException ex) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AUTH_INVALID_RESPONSE",
                        "Phản hồi tạo tài khoản từ máy chủ xác thực không hợp lệ.");
            }
        }

        String lower = respBody.toLowerCase(Locale.ROOT);
        if (status == 422 || status == 409
                || lower.contains("already been registered")
                || lower.contains("already exists")
                || lower.contains("email_exists")) {
            // Caller already confirmed email does not exist in app_users;
            // if an orphan user remains in Supabase auth.users, delete it and recreate cleanly.
            if (allowOrphanCleanup && deleteOrphanSupabaseUserByEmail(email, hasActiveAccount)) {
                log.info("supabase.admin cleaned orphan auth user and retrying create email={}", email);
                return createConfirmedEmailUser(email, role, hasActiveAccount, false);
            }
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "EMAIL_ALREADY_EXISTS",
                    "Email này đã được đăng ký. Vui lòng chuyển sang mục Đăng nhập.");
        }

        log.warn("supabase.admin create-user failed status={} body={}", status, respBody);
        throw new ApiException(
                HttpStatus.BAD_GATEWAY,
                "AUTH_CREATE_FAILED",
                "Không thể tạo tài khoản mới lúc này. Vui lòng thử lại sau.");
    }

    private boolean deleteOrphanSupabaseUserByEmail(String email, Predicate<UUID> hasActiveAccount) {
        try {
            String encoded = URLEncoder.encode(email, StandardCharsets.UTF_8);
            URI listUri = URI.create(supabase.url() + "/auth/v1/admin/users?page=1&per_page=50&filter=" + encoded);
            HttpRequest listReq = HttpRequest.newBuilder(listUri)
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + supabase.serviceRoleKey())
                    .header("apikey", supabase.serviceRoleKey())
                    .GET()
                    .build();
            HttpResponse<String> listResp = http.send(listReq, HttpResponse.BodyHandlers.ofString());
            if (listResp.statusCode() < 200 || listResp.statusCode() >= 300 || listResp.body() == null) {
                return false;
            }
            JsonNode root = json.readTree(listResp.body());
            JsonNode usersNode = root.isArray() ? root : root.path("users");
            if (!usersNode.isArray()) {
                return false;
            }
            String orphanId = null;
            for (JsonNode u : usersNode) {
                String uEmail = u.path("email").asText("");
                if (email.equalsIgnoreCase(uEmail.strip())) {
                    orphanId = u.path("id").asText("");
                    break;
                }
            }
            if (orphanId == null || orphanId.isBlank()) {
                return false;
            }
            if (hasActiveAccount.test(UUID.fromString(orphanId))) {
                log.warn("supabase.admin auth user {} still has an active account, not deleting it", orphanId);
                return false;
            }

            URI delUri = URI.create(supabase.url() + "/auth/v1/admin/users/" + orphanId);
            HttpRequest delReq = HttpRequest.newBuilder(delUri)
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + supabase.serviceRoleKey())
                    .header("apikey", supabase.serviceRoleKey())
                    .DELETE()
                    .build();
            HttpResponse<String> delResp = http.send(delReq, HttpResponse.BodyHandlers.ofString());
            return delResp.statusCode() >= 200 && delResp.statusCode() < 300;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return false;
        } catch (IOException ex) {
            log.warn("supabase.admin orphan-cleanup failed email={} msg={}", email, ex.getMessage());
            return false;
        }
    }
}