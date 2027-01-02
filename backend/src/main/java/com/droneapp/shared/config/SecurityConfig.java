package com.droneapp.shared.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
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
     * Supports modern Supabase asymmetric JWKS keys (ES256 P-256 and RS256) as well as legacy HS256 symmetric secrets.
     */
    @Bean
    JwtDecoder jwtDecoder(SupabaseProperties supabase, Clock clock) {
        var timestamps = new JwtTimestampValidator(Duration.ofSeconds(30));
        timestamps.setClock(clock);
        List<OAuth2TokenValidator<Jwt>> validators = new ArrayList<>();
        validators.add(timestamps);
        if (supabase.hasUrl()) {
            validators.add(new JwtIssuerValidator(supabase.issuer()));
        }
        var validator = new DelegatingOAuth2TokenValidator<>(validators);

        NimbusJwtDecoder jwksDecoder = null;
        if (supabase.hasUrl()) {
            jwksDecoder = NimbusJwtDecoder.withJwkSetUri(supabase.jwksUri())
                    .jwsAlgorithms(algorithms -> {
                        algorithms.add(SignatureAlgorithm.ES256);
                        algorithms.add(SignatureAlgorithm.RS256);
                    })
                    .build();
            jwksDecoder.setJwtValidator(validator);
        }

        NimbusJwtDecoder hmacDecoder = null;
        if (supabase.hasJwtSecret()) {
            byte[] keyBytes = supabase.jwtSecret().getBytes(StandardCharsets.UTF_8);
            var secretKey = new SecretKeySpec(keyBytes, "HmacSHA256");
            hmacDecoder = NimbusJwtDecoder.withSecretKey(secretKey).macAlgorithm(MacAlgorithm.HS256).build();
            hmacDecoder.setJwtValidator(validator);
        }

        if (jwksDecoder != null && hmacDecoder != null) {
            final NimbusJwtDecoder jwks = jwksDecoder;
            final NimbusJwtDecoder hmac = hmacDecoder;
            return token -> isHs256Header(token) ? hmac.decode(token) : jwks.decode(token);
        }
        if (jwksDecoder != null) {
            return jwksDecoder;
        }
        if (hmacDecoder != null) {
            return hmacDecoder;
        }
        throw new IllegalStateException(
                "Set SUPABASE_URL (for JWKS) or SUPABASE_JWT_SECRET to verify Supabase JWTs.");
    }

    private static boolean isHs256Header(String token) {
        if (token == null) return false;
        int dot = token.indexOf('.');
        if (dot <= 0) return false;
        try {
            String headerJson = new String(java.util.Base64.getUrlDecoder().decode(token.substring(0, dot)), StandardCharsets.UTF_8);
            return headerJson.contains("\"HS256\"");
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, DeviceJwtConverter converter,
                                            SecurityErrorHandler errors) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                .formLogin(form -> form.disable())
                .httpBasic(basic -> basic.disable())
                .logout(logout -> logout.disable())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/webhooks/payments/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/services", "/api/v1/pricing", "/api/v1/ping").permitAll()
                        .requestMatchers(HttpMethod.HEAD, "/api/v1/ping").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/uploads/kyc/signed-url").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/uploads", "/api/v1/uploads/kyc").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/otp", "/api/v1/admin/auth/verify").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/register", "/api/v1/auth/register/ocr-cccd",
                                "/api/v1/auth/register/verify-face").permitAll()
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/partner/me").authenticated()
                        .requestMatchers("/api/v1/partner/drones", "/api/v1/partner/drones/**").authenticated()
                        .requestMatchers("/api/v1/partner/**").hasAnyRole("PARTNER", "PILOT")
                        .requestMatchers("/api/v1/pilot/**").hasRole("PILOT")
                        .requestMatchers("/api/v1/farms/**", "/api/v1/gardens", "/api/v1/gardens/**", "/api/v1/no-fly-zones",
                                "/api/v1/kyc/ai/**",
                                "/api/v1/wallet", "/api/v1/wallet/**",
                                "/api/v1/orders", "/api/v1/orders/**", "/api/v1/payments/**",
                                "/api/v1/users/me", "/api/v1/users/me/**", "/api/v1/notifications/**",
                                "/api/v1/partner-registration", "/api/v1/partner-registration/**", "/api/v1/invitations/**")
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
        return source;
    }
}