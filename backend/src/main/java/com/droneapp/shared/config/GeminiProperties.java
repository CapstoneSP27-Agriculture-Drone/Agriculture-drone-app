package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "agridrone.gemini")
public record GeminiProperties(
        String apiKey,
        String model,
        String baseUrl,
        Duration timeout
) {
    public GeminiProperties {
        apiKey = apiKey == null ? "" : apiKey.strip();
        model = (model == null || model.isBlank()) ? "gemini-3.5-flash-lite" : model.strip();
        baseUrl = (baseUrl == null || baseUrl.isBlank())
                ? "https://generativelanguage.googleapis.com/v1beta"
                : baseUrl.strip().replaceAll("/+$", "");
        timeout = timeout == null ? Duration.ofSeconds(30) : timeout;
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty();
    }
}
