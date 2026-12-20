package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("agridrone.bootstrap-admin")
public record BootstrapAdminProperties(String phone, String fullName) { }
