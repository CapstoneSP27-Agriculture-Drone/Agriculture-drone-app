package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties("agridrone.cors")
public record CorsProperties(List<String> allowedOrigins) { }
