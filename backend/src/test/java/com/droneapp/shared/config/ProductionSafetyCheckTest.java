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
    private static final StorageProperties CLOUD = new StorageProperties(
            new StorageProperties.Supabase("https://example.supabase.co", "service-role-key", null, null, null));
    private static final StorageProperties UNCONFIGURED_STORAGE = new StorageProperties(null);
    private static final CorsProperties WEB = new CorsProperties(List.of("https://app.agridrone.vn"));
    private static final CorsProperties DEV_CORS = new CorsProperties(List.of("http://localhost:*", "https://app.agridrone.vn"));

    @Test
    void productionRequiresSupabaseAuthConfig() {
        assertThatThrownBy(() -> new ProductionSafetyCheck(prod(), SUPABASE_EMPTY, CLOUD, WEB).verify())
                .hasMessageContaining("SUPABASE_URL");
    }

    @Test
    void productionRequiresSupabaseStorageConfig() {
        assertThatThrownBy(() -> new ProductionSafetyCheck(prod(), SUPABASE_OK, UNCONFIGURED_STORAGE, WEB).verify())
                .hasMessageContaining("SUPABASE_SERVICE_ROLE_KEY");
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
    void developerMachinesSkipProductionChecks() {
        assertThatCode(() -> new ProductionSafetyCheck(new MockEnvironment(), SUPABASE_EMPTY, UNCONFIGURED_STORAGE, DEV_CORS).verify())
                .doesNotThrowAnyException();
    }
}
