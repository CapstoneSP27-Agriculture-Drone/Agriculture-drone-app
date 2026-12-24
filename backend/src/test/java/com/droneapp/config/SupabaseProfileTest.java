package com.droneapp.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;

class SupabaseProfileTest {
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues(
                    "spring.profiles.active=supabase",
                    "DB_URL=jdbc:postgresql://example.invalid:5432/postgres?sslmode=require",
                    "DB_USERNAME=profile-test-user",
                    "DB_PASSWORD=profile-test-password",
                    "SUPABASE_URL=https://example.supabase.co");

    @Test
    void usesExplicitPostgresCredentialsWithoutStartingAConnection() {
        runner.run(context -> {
            assertThat(context).hasNotFailed();
            var env = context.getEnvironment();
            assertThat(env.getProperty("spring.datasource.url"))
                    .isEqualTo("jdbc:postgresql://example.invalid:5432/postgres?sslmode=require");
            assertThat(env.getProperty("spring.datasource.username")).isEqualTo("profile-test-user");
            assertThat(env.getProperty("spring.datasource.driver-class-name")).isEqualTo("org.postgresql.Driver");
        });
    }

    @Test
    void allDatabaseComponentsUseThePrivateSchemaAndPostgisSearchPath() {
        runner.run(context -> {
            var env = context.getEnvironment();
            assertThat(env.getProperty("spring.datasource.hikari.connection-init-sql"))
                    .isEqualTo("SET search_path TO agri_drone, extensions, public");
            assertThat(env.getProperty("spring.jpa.properties.hibernate.default_schema")).isEqualTo("agri_drone");
            assertThat(env.getProperty("spring.flyway.schemas")).isEqualTo("agri_drone");
            assertThat(env.getProperty("spring.flyway.default-schema")).isEqualTo("agri_drone");
            assertThat(env.getProperty("spring.jpa.hibernate.ddl-auto")).isEqualTo("validate");
            assertThat(env.getProperty("spring.flyway.baseline-on-migrate", Boolean.class)).isFalse();
        });
    }

    @Test
    void supabaseAndPoolDefaults() {
        runner.run(context -> {
            var env = context.getEnvironment();
            assertThat(env.getProperty("supabase.url")).isEqualTo("https://example.supabase.co");
            assertThat(env.getProperty("supabase.storage.bucket-public")).isEqualTo("agridrone-public");
            assertThat(env.getProperty("supabase.storage.bucket-kyc")).isEqualTo("agridrone-kyc");
            assertThat(env.getProperty("agridrone.storage.supabase.public-bucket")).isEqualTo("agridrone-public");
            assertThat(env.getProperty("agridrone.storage.supabase.private-bucket")).isEqualTo("agridrone-kyc");
            assertThat(env.getProperty("spring.datasource.hikari.maximum-pool-size", Integer.class)).isEqualTo(5);
        });
    }
}
