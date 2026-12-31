package com.droneapp.module.iam.controller;

import com.droneapp.module.iam.dto.PublicRegistrationDtos;
import com.droneapp.module.iam.service.PublicRegistrationService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public registration endpoints combining role selection, email, and inline CCCD KYC
 * (no OTP required at registration; OTP is required on subsequent sign-in).
 */
@RestController
@RequestMapping("/api/v1/auth/register")
public class PublicRegistrationController {
    private final PublicRegistrationService registrationService;

    public PublicRegistrationController(PublicRegistrationService registrationService) {
        this.registrationService = registrationService;
    }

    @PostMapping("/ocr-cccd")
    public KycAiDtos.OcrDocumentResult ocrCccd(
            @Valid @RequestBody PublicRegistrationDtos.OcrCccdRequest request) {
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
            @Valid @RequestBody PublicRegistrationDtos.RegisterWithKycRequest request) {
        return registrationService.registerWithKyc(request);
    }
}
