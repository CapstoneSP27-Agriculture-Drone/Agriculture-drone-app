package com.droneapp.module.kyc.controller;

import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.FaceVerificationService;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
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
 * REST API KYC bán tự động (Human-in-the-loop):
 * OCR giấy tờ dùng Gemini Multimodal, đối chiếu khuôn mặt dùng {@link FaceVerificationService} (mặc định ONNX YuNet + SFace).
 */
@RestController
@RequestMapping("/api/v1/kyc/ai")
public class KycAiController {
    private final GeminiKycService geminiKyc;
    private final FaceVerificationService faceVerification;
    private final ObjectStorage storage;
    private final UserService userService;

    public KycAiController(GeminiKycService geminiKyc,
                           FaceVerificationService faceVerification,
                           ObjectStorage storage,
                           UserService userService) {
        this.geminiKyc = geminiKyc;
        this.faceVerification = faceVerification;
        this.storage = storage;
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
        Actor actor = Actor.of(auth);
        String cccdKey = validateStorageAccess(actor, request.cccdFrontKey());
        String selfieKey = validateStorageAccess(actor, request.selfieKey());

        var cccdObj = storage.get(ObjectStorage.Visibility.PRIVATE, cccdKey)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CCCD_IMAGE_NOT_FOUND",
                        "Không tìm thấy ảnh CCCD mặt trước."));
        var selfieObj = storage.get(ObjectStorage.Visibility.PRIVATE, selfieKey)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SELFIE_IMAGE_NOT_FOUND",
                        "Không tìm thấy ảnh chân dung Selfie."));

        return faceVerification.compareFaces(
                cccdObj.bytes(), cccdObj.contentType(),
                selfieObj.bytes(), selfieObj.contentType());
    }

    @PostMapping("/verify-submission")
    public KycAiDtos.SubmissionVerificationResponse verifySubmission(
            Authentication auth,
            @Valid @RequestBody KycAiDtos.VerifySubmissionRequest request) {
        return geminiKyc.verifySubmission(Actor.of(auth), request);
    }

    private static String validateStorageAccess(Actor actor, String rawKey) {
        String key = rawKey == null ? "" : rawKey.strip();
        boolean isOwner = StorageKeys.isKycKeyOf(actor.userId(), key);
        boolean isAdmin = actor.role() == Role.ADMIN && StorageKeys.isKycKey(key);
        if (!isOwner && !isAdmin) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN_KYC_DOCUMENT",
                    "Bạn không có quyền chạy đối chiếu khuôn mặt trên tài liệu không thuộc tài khoản của mình.");
        }
        return key;
    }
}
