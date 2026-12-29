package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("agridrone.push")
public record ExpoPushProperties(boolean expoEnabled, String expoUrl) {
    public ExpoPushProperties {
        expoUrl = expoUrl == null || expoUrl.isBlank()
                ? "https://exp.host/--/api/v2/push/send"
                : expoUrl.strip();
    }
}
