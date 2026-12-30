package com.droneapp.module.kyc.controller;

import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * REST API KYC bán tự động (Human-in-the-loop) tích hợp Gemini Multimodal.
 */
@RestController
@RequestMapping("/api/v1/kyc/ai")
public class KycAiController {
    private final GeminiKycService geminiKyc;
    private final UserService userService;

    public KycAiController(GeminiKycService geminiKyc, UserService userService) {
        this.geminiKyc = geminiKyc;
        this.userService = userService;
    }

    @PostMapping("/extract-document")
    public KycAiDtos.OcrDocumentResult extractDocument(
            Authentication auth,
            @Valid @RequestBody KycAiDtos.ExtractDocumentRequest request) {
        Actor actor = Actor.of(auth);
        KycAiDtos.OcrDocumentResult result = geminiKyc.extractDocumentFromStorage(
                actor, request.storageKey(), request.expectedDocType());
        // Bước 3–4: Ngay sau khi đọc CCCD mặt trước, kiểm tra trùng CCCD theo cùng vai trò
        if (request.expectedDocType() == KycDocType.CCCD_FRONT
                && result.isValidFormat()
                && result.documentNumber() != null
                && !result.documentNumber().isBlank()) {
            var dupMsg = userService.checkDuplicateCccdForSameRole(
                    actor.userId(), actor.role(), result.documentNumber());
            if (dupMsg.isPresent()) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "DUPLICATE_ID_NUMBER",
                        dupMsg.get(),
                        Map.of("idNumber", dupMsg.get())
                );
            }
        }
        return result;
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
