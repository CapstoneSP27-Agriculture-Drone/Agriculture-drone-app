package com.droneapp.shared.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    /**
     * Verifies Supabase Auth JWTs.
     * Primary: JWKS endpoint ({@code ${supabase.url}/auth/v1/.well-known/jwks.json}).
     * Fallback: HS256 symmetric secret ({@code SUPABASE_JWT_SECRET}) when explicitly set (legacy Supabase projects / tests).
     */
    @Bean
    JwtDecoder jwtDecoder(SupabaseProperties supabase, Clock clock) {
        NimbusJwtDecoder decoder;
        if (supabase.hasJwtSecret()) {
            byte[] keyBytes = supabase.jwtSecret().getBytes(StandardCharsets.UTF_8);
            var secretKey = new SecretKeySpec(keyBytes, "HmacSHA256");
            decoder = NimbusJwtDecoder.withSecretKey(secretKey).macAlgorithm(MacAlgorithm.HS256).build();
        } else if (supabase.hasUrl()) {
            decoder = NimbusJwtDecoder.withJwkSetUri(supabase.jwksUri()).build();
        } else {
            throw new IllegalStateException(
                    "Set SUPABASE_URL (for JWKS) or SUPABASE_JWT_SECRET to verify Supabase JWTs.");
        }

        var timestamps = new JwtTimestampValidator(Duration.ofSeconds(30));
        timestamps.setClock(clock);
        List<OAuth2TokenValidator<Jwt>> validators = new ArrayList<>();
        validators.add(timestamps);
        if (supabase.hasUrl()) {
            validators.add(new JwtIssuerValidator(supabase.issuer()));
        }
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(validators));
        return decoder;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, DeviceJwtConverter converter,
                                            SecurityErrorHandler errors) throws Exception {
        return http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/api/v1/services", "/api/v1/pricing",
                                "/uploads/**", "/api/v1/uploads/**", "/api/v1/ping").permitAll()
                        .requestMatchers(HttpMethod.HEAD, "/api/v1/ping", "/uploads/**", "/api/v1/uploads/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/uploads", "/api/v1/uploads/kyc").authenticated()
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/v1/partner/**").hasAnyRole("PARTNER", "PILOT")
                        .requestMatchers("/api/v1/pilot/**").hasRole("PILOT")
                        .requestMatchers("/api/v1/farms/**", "/api/v1/orders/**", "/api/v1/users/me", "/api/v1/users/me/**",
                                "/api/v1/partner-registration", "/api/v1/invitations/**")
                        .authenticated()
                        .anyRequest().denyAll())
                .exceptionHandling(handler -> handler.authenticationEntryPoint(errors).accessDeniedHandler(errors))
                .oauth2ResourceServer(resource -> resource
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(converter))
                        .authenticationEntryPoint(errors).accessDeniedHandler(errors))
                .build();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(CorsProperties properties) {
        var config = new CorsConfiguration();
        config.setAllowedOriginPatterns(properties.allowedOrigins());
        config.setAllowedMethods(List.of("GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);
        var source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        source.registerCorsConfiguration("/uploads/**", config);
        return source;
    }
}
