package com.droneapp.shared.config;

import com.droneapp.shared.storage.StorageProperties;
import jakarta.annotation.PostConstruct;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/** Refuses to start in the "prod" profile with settings that are only acceptable on a developer machine. */
@Component
public class ProductionSafetyCheck {
    private final Environment environment;
    private final SupabaseProperties supabase;
    private final StorageProperties storage;
    private final CorsProperties cors;

    public ProductionSafetyCheck(Environment environment, SupabaseProperties supabase,
                                 StorageProperties storage, CorsProperties cors) {
        this.environment = environment;
        this.supabase = supabase;
        this.storage = storage;
        this.cors = cors;
    }

    @PostConstruct
    void verify() {
        if (!environment.acceptsProfiles(Profiles.of("prod"))) return;
        if (!supabase.hasUrl() && !supabase.hasJwtSecret()) {
            throw new IllegalStateException(
                    "SUPABASE_URL (for JWKS) or SUPABASE_JWT_SECRET must be set in production.");
        }
        if (storage.isLocal()) {
            throw new IllegalStateException(
                    "STORAGE_PROVIDER must not be 'local' in production: the server disk is wiped on every deploy.");
        }
        if (cors.allowedOrigins() == null || cors.allowedOrigins().isEmpty()
                || cors.allowedOrigins().stream().anyMatch(o -> o.contains("localhost") || o.contains("127.0.0.1") || o.equals("*"))) {
            throw new IllegalStateException(
                    "CORS_ALLOWED_ORIGINS must list the real web origins in production (no localhost, no '*').");
        }
    }
}
