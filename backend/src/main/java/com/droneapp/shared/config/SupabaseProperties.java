package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Centralized Supabase project configuration (Auth JWT/JWKS + Storage). */
@ConfigurationProperties("supabase")
public record SupabaseProperties(String url, String anonKey, String serviceRoleKey, String jwtSecret) {
    public SupabaseProperties {
        url = url == null ? "" : url.strip().replaceAll("/+$", "");
        anonKey = anonKey == null ? "" : anonKey.strip();
        serviceRoleKey = serviceRoleKey == null ? "" : serviceRoleKey.strip();
        jwtSecret = jwtSecret == null ? "" : jwtSecret.strip();
    }

    public boolean hasUrl() { return !url.isEmpty(); }
    public boolean hasJwtSecret() { return !jwtSecret.isEmpty(); }
    public String jwksUri() { return url + "/auth/v1/.well-known/jwks.json"; }
    public String issuer() { return url + "/auth/v1"; }
}
