package com.droneapp.module.admin.service;

import com.droneapp.shared.config.SupabaseProperties;
import com.droneapp.shared.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

/** Email OTP calls to Supabase Auth, which creates, sends and checks the codes. Never logs emails, codes or tokens. */
@Component
public class SupabaseOtpClient {
    private static final Logger log = LoggerFactory.getLogger(SupabaseOtpClient.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    public record Session(String accessToken, String refreshToken, long expiresIn) { }

    private record Reply(int status, JsonNode body) {
        boolean ok() { return status / 100 == 2; }
        String errorCode() { return body.path("error_code").asText(""); }
    }

    private final SupabaseProperties supabase;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();

    public SupabaseOtpClient(SupabaseProperties supabase, ObjectMapper json) {
        this.supabase = supabase;
        this.json = json;
    }

    /** Emails a code to an existing account. Never creates one: the web app has no sign-up. */
    public void sendCode(String email) {
        Reply reply = post("/otp", Map.of("email", email, "create_user", false), supabase.anonKey());
        if (reply.ok()) {
            return;
        }
        if (reply.status() == 429) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_TOO_SOON",
                    "Hệ thống vừa gửi email. Vui lòng đợi ít nhất một phút rồi thử lại.");
        }
        switch (reply.errorCode()) {
            case "otp_disabled", "signup_disabled", "user_not_found" -> throw new ApiException(
                    HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "Chưa có tài khoản nào dùng email này.");
            case "email_provider_disabled" -> throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE, "EMAIL_NOT_CONFIGURED", "Hệ thống chưa bật gửi mã qua email.");
            default -> throw unexpected("otp", reply, "EMAIL_SEND_FAILED", "Không gửi được email. Vui lòng thử lại sau.");
        }
    }

    public Session verifyCode(String email, String otp) {
        Reply reply = post("/verify", Map.of("type", "email", "email", email, "token", otp), supabase.anonKey());
        if (reply.ok() && reply.body().hasNonNull("access_token")) {
            return new Session(reply.body().path("access_token").asText(),
                    reply.body().path("refresh_token").asText(), reply.body().path("expires_in").asLong());
        }
        if (reply.status() == 429) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS",
                    "Thử mã quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.");
        }
        if ("otp_expired".equals(reply.errorCode())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "OTP_INVALID_OR_EXPIRED", "Mã OTP sai hoặc đã hết hạn.");
        }
        throw unexpected("verify", reply, "AUTH_UNAVAILABLE", "Không kiểm tra được mã OTP. Vui lòng thử lại sau.");
    }

    /** Best effort: the caller is being refused anyway. */
    public void revoke(Session session) {
        try {
            Reply reply = post("/logout?scope=local", Map.of(), session.accessToken());
            if (!reply.ok()) {
                log.warn("admin-login could not revoke a refused session, status={}", reply.status());
            }
        } catch (ApiException ex) {
            log.warn("admin-login could not revoke a refused session: {}", ex.getCode());
        }
    }

    private Reply post(String path, Map<String, Object> body, String bearer) {
        if (!supabase.hasUrl() || supabase.anonKey().isEmpty()) {
            log.error("admin-login needs SUPABASE_URL and SUPABASE_ANON_KEY");
            throw unavailable();
        }
        try {
            var request = HttpRequest.newBuilder(URI.create(supabase.issuer() + path))
                    .timeout(TIMEOUT)
                    .header("apikey", supabase.anonKey())
                    .header("Authorization", "Bearer " + bearer)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            String text = response.body();
            return new Reply(response.statusCode(), json.readTree(text.isBlank() ? "{}" : text));
        } catch (IOException ex) {
            log.error("admin-login supabase call failed: {}", ex.getClass().getSimpleName());
            throw unavailable();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable();
        }
    }

    private static ApiException unexpected(String call, Reply reply, String code, String message) {
        log.error("admin-login supabase {} failed status={} error={}", call, reply.status(), reply.errorCode());
        return new ApiException(HttpStatus.BAD_GATEWAY, code, message);
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.BAD_GATEWAY, "AUTH_UNAVAILABLE",
                "Không kết nối được máy chủ đăng nhập. Vui lòng thử lại sau.");
    }
}
