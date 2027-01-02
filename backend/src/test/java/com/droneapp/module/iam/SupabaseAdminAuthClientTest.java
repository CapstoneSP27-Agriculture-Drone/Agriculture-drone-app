package com.droneapp.module.iam;

import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.service.SupabaseAdminAuthClient;
import com.droneapp.shared.config.SupabaseProperties;
import com.droneapp.shared.exception.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Phiên bản 0.1 (31/12/2026): không xóa nhầm tài khoản đăng nhập đang dùng khi dọn tài khoản thừa. */
class SupabaseAdminAuthClientTest {
    private static final String EMAIL = "farmer@example.com";

    private final UUID oldId = UUID.randomUUID();
    private final UUID newId = UUID.randomUUID();
    private final AtomicInteger deletes = new AtomicInteger();
    private HttpServer server;
    private SupabaseAdminAuthClient client;

    @BeforeEach
    void setUp() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/auth/v1/admin/users", exchange -> {
            int status = 200;
            String body = "{}";
            switch (exchange.getRequestMethod()) {
                case "POST" -> {
                    boolean emailFree = deletes.get() > 0;
                    status = emailFree ? 200 : 422;
                    body = emailFree ? "{\"id\":\"" + newId + "\"}" : "{\"error_code\":\"email_exists\"}";
                }
                case "GET" -> body = "{\"users\":[{\"id\":\"" + oldId + "\",\"email\":\"" + EMAIL + "\"}]}";
                default -> deletes.incrementAndGet();
            }
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        client = new SupabaseAdminAuthClient(
                new SupabaseProperties("http://127.0.0.1:" + server.getAddress().getPort(), "", "sb_secret_test_key", ""),
                new ObjectMapper());
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    void authUserWithActiveAccountIsNeverDeleted() {
        assertThatThrownBy(() -> client.createConfirmedEmailUser(EMAIL, Role.FARMER, oldId::equals))
                .isInstanceOf(ApiException.class)
                .extracting("code").isEqualTo("EMAIL_ALREADY_EXISTS");
        assertThat(deletes).hasValue(0);
    }

    @Test
    void orphanAuthUserIsReplaced() {
        assertThat(client.createConfirmedEmailUser(EMAIL, Role.FARMER, id -> false)).isEqualTo(newId);
        assertThat(deletes).hasValue(1);
    }
}
