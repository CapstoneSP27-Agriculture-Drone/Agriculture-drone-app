package com.droneapp.shared.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Supabase Storage configuration authenticated with the project's service role key (backend only).
 */
@ConfigurationProperties("agridrone.storage")
public record StorageProperties(Supabase supabase) {

    public StorageProperties {
        supabase = supabase == null ? new Supabase(null, null, null, null, null) : supabase;
    }

    public boolean isConfigured() {
        return !supabase.url().isEmpty() && supabase.serviceKey() != null && !supabase.serviceKey().isBlank();
    }

    public record Supabase(String url, String serviceKey, String publicBucket, String privateBucket, Duration timeout) {
        public Supabase {
            url = url == null ? "" : url.strip().replaceAll("/+$", "");
            publicBucket = publicBucket == null || publicBucket.isBlank() ? "agridrone-public" : publicBucket.strip();
            privateBucket = privateBucket == null || privateBucket.isBlank() ? "agridrone-kyc" : privateBucket.strip();
            timeout = timeout == null ? Duration.ofSeconds(10) : timeout;
        }
    }
}
