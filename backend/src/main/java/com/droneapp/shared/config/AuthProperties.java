package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("agridrone.auth")
public record AuthProperties(int trustedProxyHops) {
    public AuthProperties {
        if (trustedProxyHops < 0) {
            throw new IllegalArgumentException("trusted-proxy-hops cannot be negative.");
        }
    }
}
