package com.droneapp.shared.config;

import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfigurationSource;

/** Exposes package-private SecurityConfig builders to cross-package integration tests. */
public final class TestSecurityFilterChainFactory {
    private static final SecurityConfig SECURITY_CONFIG = new SecurityConfig();

    private TestSecurityFilterChainFactory() { }

    public static SecurityFilterChain create(HttpSecurity http,
                                             DeviceJwtConverter converter,
                                             SecurityErrorHandler errors) throws Exception {
        return SECURITY_CONFIG.securityFilterChain(http, converter, errors);
    }

    public static CorsConfigurationSource cors(CorsProperties properties) {
        return SECURITY_CONFIG.corsConfigurationSource(properties);
    }
}
