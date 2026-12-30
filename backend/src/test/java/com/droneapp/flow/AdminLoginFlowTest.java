package com.droneapp.flow;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.ResultActions;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Admin email login over HTTP, with a local stand-in for Supabase Auth. No email is ever sent. */
class AdminLoginFlowTest extends AdminFlowTestBase {
    private static final String JWT_SECRET = "agridrone-test-only-supabase-jwt-secret-min-32-bytes";
    private static final AtomicInteger EMAILS = new AtomicInteger();
    private static final HttpServer SUPABASE = startSupabase();
    private static final List<String> CALLS = Collections.synchronizedList(new ArrayList<>());
    private static volatile int replyStatus;
    private static volatile String replyBody;

    private String email;
    private UUID userId;

    @DynamicPropertySource
    static void supabase(DynamicPropertyRegistry registry) {
        registry.add("supabase.url", () -> "http://127.0.0.1:" + SUPABASE.getAddress().getPort());
        registry.add("supabase.anon-key", () -> "anon");
        registry.add("supabase.jwt-secret", () -> JWT_SECRET);
        registry.add("agridrone.admin-login.otp-max-per-hour", () -> "3");
    }

    @AfterAll
    static void stop() {
        SUPABASE.stop(0);
    }

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        CALLS.clear();
        userId = UUID.randomUUID();
        email = newEmail(); // the limiter outlives a test, so each test has its own email
    }

    @Test
    void sendsUntilTheHourlyLimitPerEmail() throws Exception {
        reply(200, "{}");
        for (int i = 0; i < 3; i++) {
            sendOtp(email).andExpect(status().isNoContent());
        }
        assertThat(CALLS.getFirst()).startsWith("/otp ").contains("\"create_user\":false")
                .contains("\"email\":\"" + email + "\"");
        // Same email in capitals is still the same email, and nothing reaches Supabase.
        sendOtp(email.toUpperCase()).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("OTP_HOURLY_LIMIT"));
        assertThat(CALLS).hasSize(3);
        sendOtp(newEmail()).andExpect(status().isNoContent());
    }

    @Test
    void reportsWhySendingFailedWithoutUsingUpTheLimit() throws Exception {
        reply(422, "{\"code\":422,\"error_code\":\"otp_disabled\"}");
        sendOtp(email).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));
        reply(400, "{\"code\":400,\"error_code\":\"email_provider_disabled\"}");
        sendOtp(email).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("EMAIL_NOT_CONFIGURED"));
        reply(429, "{\"code\":429,\"error_code\":\"over_email_send_rate_limit\"}");
        sendOtp(email).andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("OTP_TOO_SOON"));
        reply(500, "oops, not json");
        sendOtp(email).andExpect(status().isBadGateway());
        reply(200, "{}");
        sendOtp(email).andExpect(status().isNoContent());
        sendOtp("abc").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void adminGetsAWorkingToken() throws Exception {
        user("ADMIN", "ACTIVE");
        String token = token();
        replySession(token);
        verify("123456").andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").value(token))
                .andExpect(jsonPath("$.refreshToken").value("refresh"))
                .andExpect(jsonPath("$.expiresIn").value(3600))
                .andExpect(jsonPath("$.user.role").value("ADMIN"));
        assertThat(CALLS).hasSize(1);
        assertThat(CALLS.getFirst()).startsWith("/verify ").contains("\"type\":\"email\"", email);
        mvc.perform(get("/api/v1/admin/kyc-submissions").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void othersAreRefusedAndTheirSessionIsRevoked() throws Exception {
        String token = token();
        user("FARMER", "ACTIVE");
        replySession(token);
        verify("123456").andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("NOT_ADMIN"))
                .andExpect(jsonPath("$.accessToken").doesNotExist());
        assertThat(CALLS).hasSize(2);
        assertThat(CALLS.get(1)).startsWith("/logout ").endsWith("Bearer " + token);

        jdbc.update("UPDATE app_users SET role = 'ADMIN', status = 'LOCKED' WHERE id = ?", userId);
        verify("123456").andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ACCOUNT_LOCKED"));
        assertThat(CALLS).hasSize(4);
    }

    @Test
    void wrongOrExpiredCode() throws Exception {
        reply(403, "{\"code\":403,\"error_code\":\"otp_expired\"}");
        verify("000000").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OTP_INVALID_OR_EXPIRED"));
        reply(429, "{\"code\":429,\"error_code\":\"over_request_rate_limit\"}");
        verify("000000").andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_ATTEMPTS"));
        verify("12ab").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void otherAdminEndpointsStayClosed() throws Exception {
        mvc.perform(get("/api/v1/admin/kyc-submissions")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/auth/otp")).andExpect(status().isUnauthorized());
    }

    private static String newEmail() {
        return "admin" + EMAILS.incrementAndGet() + "@example.com";
    }

    private ResultActions sendOtp(String rawEmail) throws Exception {
        return mvc.perform(post("/api/v1/admin/auth/otp").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + rawEmail + "\"}"));
    }

    private ResultActions verify(String otp) throws Exception {
        return mvc.perform(post("/api/v1/admin/auth/verify").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"otp\":\"" + otp + "\"}"));
    }

    private void user(String role, String status) {
        jdbc.update("INSERT INTO app_users (id, role, status, email) VALUES (?, ?, ?, ?)",
                userId, role, status, email);
    }

    private String token() throws Exception {
        var claims = new JWTClaimsSet.Builder().subject(userId.toString())
                .issuer("http://127.0.0.1:" + SUPABASE.getAddress().getPort() + "/auth/v1")
                .claim("email", email)
                .issueTime(new Date()).expirationTime(Date.from(Instant.now().plusSeconds(3600))).build();
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        jwt.sign(new MACSigner(JWT_SECRET.getBytes(StandardCharsets.UTF_8)));
        return jwt.serialize();
    }

    private static void replySession(String token) {
        reply(200, "{\"access_token\":\"" + token + "\",\"refresh_token\":\"refresh\",\"expires_in\":3600}");
    }

    private static void reply(int status, String body) {
        replyStatus = status;
        replyBody = body;
    }

    private static HttpServer startSupabase() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/auth/v1", ex -> {
                String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                CALLS.add(ex.getRequestURI().getPath().substring("/auth/v1".length()) + " " + body + " "
                        + ex.getRequestHeaders().getFirst("Authorization"));
                byte[] out = replyBody.getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(replyStatus, out.length);
                ex.getResponseBody().write(out);
                ex.close();
            });
            server.start();
            return server;
        } catch (IOException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
