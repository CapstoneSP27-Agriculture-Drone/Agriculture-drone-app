package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("agridrone.payment")
public record PaymentProperties(String provider, String webhookSecret, String checkoutBaseUrl) {
    public PaymentProperties {
        provider = provider == null || provider.isBlank() ? "mock" : provider.strip().toLowerCase();
        webhookSecret = webhookSecret == null || webhookSecret.isBlank()
                ? "dev-webhook-secret"
                : webhookSecret.strip();
        checkoutBaseUrl = checkoutBaseUrl == null || checkoutBaseUrl.isBlank()
                ? "https://sandbox.agridrone.vn/pay"
                : checkoutBaseUrl.strip().replaceAll("/+$", "");
    }
}
