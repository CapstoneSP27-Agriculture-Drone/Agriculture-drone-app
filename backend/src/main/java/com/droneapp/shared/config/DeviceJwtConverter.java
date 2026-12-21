package com.droneapp.shared.config;

import com.droneapp.module.iam.repository.UserRepository;
import org.springframework.core.convert.converter.Converter;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** Resolves the Supabase JWT subject (auth.users.id) to an active app_users record. */
@Component
public class DeviceJwtConverter implements Converter<Jwt, AbstractAuthenticationToken> {
    private final UserRepository users;

    public DeviceJwtConverter(UserRepository users) {
        this.users = users;
    }

    @Override
    public AbstractAuthenticationToken convert(@NonNull Jwt jwt) {
        try {
            UUID userId = UUID.fromString(jwt.getSubject());
            var user = users.findById(Objects.requireNonNull(userId))
                    .orElseThrow(() -> new InvalidBearerTokenException("User not provisioned."));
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
