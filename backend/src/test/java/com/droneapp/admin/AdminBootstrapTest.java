package com.droneapp.admin;

import com.droneapp.module.admin.service.AdminBootstrap;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.shared.config.BootstrapAdminProperties;
import com.droneapp.shared.config.SupabaseProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class AdminBootstrapTest {
    private static final Instant NOW = Instant.parse("2026-12-24T02:00:00Z");

    private UserRepository users;
    private final Map<UUID, User> store = new HashMap<>();
    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final ObjectMapper json = new ObjectMapper();

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        when(users.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.<UUID>getArgument(0))));
        when(users.findByPhoneAndRoleAndDeletedAtIsNull(any(), any())).thenAnswer(inv -> store.values().stream()
                .filter(u -> inv.getArgument(0).equals(u.getPhone()) && u.getRole() == inv.getArgument(1))
                .findFirst());
        when(users.saveAndFlush(any())).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            store.put(u.getId(), u);
            return u;
        });
    }

    @Test
    void farmerOrPilotWhoTypedTheAdminPhoneIsNotPromoted() {
        UUID farmer = UUID.randomUUID();
        UUID pilot = UUID.randomUUID();
        store.put(farmer, new User(farmer, Role.FARMER, "Kẻ mạo danh", "+84912345678", "a@example.com", NOW));
        store.put(pilot, new User(pilot, Role.PARTNER, "Kẻ mạo danh", "+84912345678", "b@example.com", NOW));

        bootstrapWithoutSupabase().run(new DefaultApplicationArguments());

        assertThat(store.get(farmer).getRole()).isEqualTo(Role.FARMER);
        assertThat(store.get(pilot).getRole()).isEqualTo(Role.PARTNER);
    }

    @Test
    void existingAdminGetsBootstrapNameAndApproval() {
        UUID id = UUID.randomUUID();
        store.put(id, new User(id, Role.ADMIN, null, "+84912345678", null, NOW));

        bootstrapWithoutSupabase().run(new DefaultApplicationArguments());

        assertThat(store.get(id).getFullName()).isEqualTo("Quản lý Hệ thống");
        assertThat(store.get(id).isKycApproved()).isTrue();
    }

    private AdminBootstrap bootstrapWithoutSupabase() {
        return new AdminBootstrap(new BootstrapAdminProperties("0912345678", "Quản lý Hệ thống"),
                new SupabaseProperties("", "", "", ""), users, json, clock);
    }

    @Test
    void preCreatesInitialAdminAccountViaSupabaseAdminApiOnDeploy() throws Exception {
        UUID createdAuthId = UUID.randomUUID();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/auth/v1/admin/users", exchange -> {
            String response = "{\"id\":\"" + createdAuthId + "\",\"phone\":\"+84912345678\"}";
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(201, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
            var bootstrap = new AdminBootstrap(
                    new BootstrapAdminProperties("+84912345678", "Nguyễn Quản Lý"),
                    new SupabaseProperties(baseUrl, "", "sb_secret_test_key", ""),
                    users,
                    json,
                    clock);

            bootstrap.run(new DefaultApplicationArguments());

            User created = store.get(createdAuthId);
            assertThat(created).isNotNull();
            assertThat(created.getRole()).isEqualTo(Role.ADMIN);
            assertThat(created.getPhone()).isEqualTo("+84912345678");
            assertThat(created.getFullName()).isEqualTo("Nguyễn Quản Lý");
            assertThat(created.isKycApproved()).isTrue();
        } finally {
            server.stop(0);
        }
    }
}
