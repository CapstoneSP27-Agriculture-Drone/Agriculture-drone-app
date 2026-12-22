package com.droneapp.shared.config;

import com.droneapp.module.iam.service.JwtUserProvisioningService;
import org.springframework.core.convert.converter.Converter;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

/** Resolves (or auto-provisions on first Supabase login) the JWT subject to an active app_users record. */
@Component
public class DeviceJwtConverter implements Converter<Jwt, AbstractAuthenticationToken> {
    private final JwtUserProvisioningService provisioning;

    public DeviceJwtConverter(JwtUserProvisioningService provisioning) {
        this.provisioning = provisioning;
    }

    @Override
    public AbstractAuthenticationToken convert(@NonNull Jwt jwt) {
        try {
            UUID userId = UUID.fromString(jwt.getSubject());
            var user = provisioning.resolveOrProvision(userId, jwt);
            if (!user.isActive()) {
                throw new InvalidBearerTokenException("Account is not active.");
            }
            return new JwtAuthenticationToken(
                    jwt,
                    List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())),
                    userId.toString());
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new InvalidBearerTokenException("Invalid token claims.", ex);
        }
    }
}
