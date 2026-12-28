package com.droneapp.module.kyc.controller;

import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST API KYC bán tự động (Human-in-the-loop) tích hợp Gemini 2.5 Flash Multimodal.
 */
@RestController
@RequestMapping("/api/v1/kyc/ai")
public class KycAiController {
    private final GeminiKycService geminiKyc;

    public KycAiController(GeminiKycService geminiKyc) {
        this.geminiKyc = geminiKyc;
    }

    @PostMapping("/extract-document")
    public KycAiDtos.OcrDocumentResult extractDocument(
            Authentication auth,
            @Valid @RequestBody KycAiDtos.ExtractDocumentRequest request) {
        return geminiKyc.extractDocumentFromStorage(
                Actor.of(auth), request.storageKey(), request.expectedDocType());
    }

    @PostMapping("/compare-faces")
    public KycAiDtos.FaceCompareResult compareFaces(
            Authentication auth,
            @Valid @RequestBody KycAiDtos.CompareFacesRequest request) {
        return geminiKyc.compareFacesFromStorage(
                Actor.of(auth), request.cccdFrontKey(), request.selfieKey());
    }

    @PostMapping("/verify-submission")
    public KycAiDtos.SubmissionVerificationResponse verifySubmission(
            Authentication auth,
            @Valid @RequestBody KycAiDtos.VerifySubmissionRequest request) {
        return geminiKyc.verifySubmission(Actor.of(auth), request);
    }
}
