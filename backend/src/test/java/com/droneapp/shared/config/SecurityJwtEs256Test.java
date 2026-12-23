package com.droneapp.shared.config;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SecurityJwtEs256Test {

    @Test
    void decodesSupabaseEs256TokenFromJwks() throws Exception {
        ECKey ecJwk = new ECKeyGenerator(Curve.P_256)
                .keyID("supabase-es256-kid")
                .algorithm(JWSAlgorithm.ES256)
                .generate();
        String jwksJson = new JWKSet(ecJwk.toPublicJWK()).toString();

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/auth/v1/.well-known/jwks.json", exchange -> {
            byte[] body = jwksJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();

        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
            SupabaseProperties props = new SupabaseProperties(baseUrl, "", "", "optional-legacy-hs256-secret-32bytes!!");
            JwtDecoder decoder = new SecurityConfig().jwtDecoder(props, Clock.systemUTC());

            String subject = UUID.randomUUID().toString();
            Instant now = Instant.now();
            JWTClaimsSet claims = new JWTClaimsSet.Builder()
                    .subject(subject)
                    .issuer(baseUrl + "/auth/v1")
                    .claim("email", "farmer@agridrone.vn")
                    .issueTime(Date.from(now))
                    .expirationTime(Date.from(now.plusSeconds(3600)))
                    .build();

            SignedJWT signedJwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(ecJwk.getKeyID()).build(),
                    claims
            );
            signedJwt.sign(new ECDSASigner(ecJwk));

            Jwt decoded = decoder.decode(signedJwt.serialize());
            assertThat(decoded.getSubject()).isEqualTo(subject);
            assertThat(decoded.getClaimAsString("email")).isEqualTo("farmer@agridrone.vn");
        } finally {
            server.stop(0);
        }
    }
}
