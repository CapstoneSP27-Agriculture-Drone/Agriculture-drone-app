package com.droneapp.module.kyc.service;

import com.droneapp.module.kyc.dto.KycAiDtos;

/**
 * Abstraction for comparing a CCCD portrait image against a live selfie image.
 * Implementations are selected via {@code app.kyc.face.provider} ({@code onnx} default, {@code gemini} fallback).
 */
public interface FaceVerificationService {
    KycAiDtos.FaceCompareResult compareFaces(
            byte[] idCardBytes,
            String idCardMime,
            byte[] selfieBytes,
            String selfieMime);

    boolean isConfigured();
}
