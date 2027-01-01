package com.droneapp.module.kyc.service;

import com.droneapp.module.kyc.dto.KycAiDtos;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

/**
 * Fallback {@link FaceVerificationService} delegating to {@link GeminiKycService#compareFaces}.
 * Enabled when {@code app.kyc.face.provider=gemini}.
 */
@Service
@ConditionalOnProperty(prefix = "app.kyc.face", name = "provider", havingValue = "gemini")
public class GeminiFaceVerificationService implements FaceVerificationService {
    private final GeminiKycService geminiKyc;

    public GeminiFaceVerificationService(GeminiKycService geminiKyc) {
        this.geminiKyc = geminiKyc;
    }

    @Override
    public KycAiDtos.FaceCompareResult compareFaces(
            byte[] idCardBytes,
            String idCardMime,
            byte[] selfieBytes,
            String selfieMime) {
        return geminiKyc.compareFaces(idCardBytes, idCardMime, selfieBytes, selfieMime);
    }

    @Override
    public boolean isConfigured() {
        return geminiKyc != null && geminiKyc.isConfigured();
    }
}
