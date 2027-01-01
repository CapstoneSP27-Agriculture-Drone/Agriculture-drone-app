package com.droneapp.module.iam.controller;

import com.droneapp.module.iam.dto.PublicRegistrationDtos;
import com.droneapp.module.iam.service.PublicRegistrationService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.shared.config.AuthProperties;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Public registration endpoints combining role selection, email, and inline CCCD KYC
 * (no OTP required at registration; OTP is required on subsequent sign-in).
 * #21: Enforces per-IP rate limiting to protect Gemini AI OCR/face-compare quota.
 */
@RestController
@RequestMapping("/api/v1/auth/register")
public class PublicRegistrationController {
    private static final int MAX_REQUESTS_PER_WINDOW = 15;
    private static final Duration RATE_WINDOW = Duration.ofMinutes(10);

    private final PublicRegistrationService registrationService;
    private final AuthProperties authProperties;
    private final Clock clock;
    private final ConcurrentHashMap<String, Deque<Instant>> requestWindows = new ConcurrentHashMap<>();

    public PublicRegistrationController(PublicRegistrationService registrationService,
                                        AuthProperties authProperties,
                                        Clock clock) {
        this.registrationService = registrationService;
        this.authProperties = authProperties;
        this.clock = clock;
    }

    @PostMapping("/ocr-cccd")
    public KycAiDtos.OcrDocumentResult ocrCccd(
            @Valid @RequestBody PublicRegistrationDtos.OcrCccdRequest request,
            HttpServletRequest http) {
        enforceRateLimit(http);
        return registrationService.ocrCccdForRegistration(request);
    }

    /** Called as soon as the selfie is taken, before the person submits the form. */
    @PostMapping("/verify-face")
    public PublicRegistrationDtos.VerifyFaceResponse verifyFace(
            @Valid @RequestBody PublicRegistrationDtos.VerifyFaceRequest request) {
        return registrationService.verifyFace(request);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PublicRegistrationDtos.RegisterWithKycResponse register(
            @Valid @RequestBody PublicRegistrationDtos.RegisterWithKycRequest request,
            HttpServletRequest http) {
        enforceRateLimit(http);
        return registrationService.registerWithKyc(request);
    }

    private void enforceRateLimit(HttpServletRequest http) {
        String ip = ClientIp.resolve(http, authProperties.trustedProxyHops());
        String key = (ip == null || ip.isBlank()) ? "unknown" : ip;
        Instant now = clock.instant();
        Instant cutoff = now.minus(RATE_WINDOW);

        Deque<Instant> timestamps = requestWindows.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= MAX_REQUESTS_PER_WINDOW) {
                throw new ApiException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "RATE_LIMIT_EXCEEDED",
                        "Bạn đã gửi quá nhiều yêu cầu xác thực trong thời gian ngắn. Vui lòng thử lại sau 10 phút."
                );
            }
            timestamps.addLast(now);
        }
    }
}
