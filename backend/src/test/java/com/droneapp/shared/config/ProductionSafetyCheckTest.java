package com.droneapp.shared.config;

import com.droneapp.shared.storage.StorageProperties;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ProductionSafetyCheckTest {
    private static MockEnvironment prod() {
        var env = new MockEnvironment();
        env.setActiveProfiles("prod");
        return env;
    }

    private static final SupabaseProperties SUPABASE_OK =
            new SupabaseProperties("https://example.supabase.co", "", "service-role-key", "");
    private static final SupabaseProperties SUPABASE_EMPTY =
            new SupabaseProperties("", "", "", "");
    private static final StorageProperties CLOUD = new StorageProperties("supabase", null, null);
    private static final StorageProperties LOCAL = new StorageProperties("local", null, null);
    private static final CorsProperties WEB = new CorsProperties(List.of("https://app.agridrone.vn"));
    private static final CorsProperties DEV_CORS = new CorsProperties(List.of("http://localhost:*", "https://app.agridrone.vn"));

    @Test
    void productionRequiresSupabaseAuthConfig() {
        assertThatThrownBy(() -> new ProductionSafetyCheck(prod(), SUPABASE_EMPTY, CLOUD, WEB).verify())
                .hasMessageContaining("SUPABASE_URL");
    }

    @Test
    void productionRefusesToKeepUploadsOnTheServerDisk() {
        assertThatThrownBy(() -> new ProductionSafetyCheck(prod(), SUPABASE_OK, LOCAL, WEB).verify())
                .hasMessageContaining("STORAGE_PROVIDER");
    }

    @Test
    void productionRefusesDevelopmentCorsOrigins() {
        assertThatThrownBy(() -> new ProductionSafetyCheck(prod(), SUPABASE_OK, CLOUD, DEV_CORS).verify())
                .hasMessageContaining("CORS_ALLOWED_ORIGINS");
        assertThatThrownBy(() -> new ProductionSafetyCheck(prod(), SUPABASE_OK, CLOUD,
                new CorsProperties(List.of("*"))).verify()).hasMessageContaining("CORS_ALLOWED_ORIGINS");
    }

    @Test
    void productionStartsWithSafeSettings() {
        assertThatCode(() -> new ProductionSafetyCheck(prod(), SUPABASE_OK, CLOUD, WEB).verify())
                .doesNotThrowAnyException();
    }

    @Test
    void developerMachinesAllowLocalStorageAndLocalhostCors() {
        assertThatCode(() -> new ProductionSafetyCheck(new MockEnvironment(), SUPABASE_EMPTY, LOCAL, DEV_CORS).verify())
                .doesNotThrowAnyException();
    }
}
