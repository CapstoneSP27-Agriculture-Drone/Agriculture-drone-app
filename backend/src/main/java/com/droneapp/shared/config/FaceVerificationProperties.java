package com.droneapp.shared.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration for local/cloud KYC face verification provider.
 * Bound from {@code app.kyc.face.*}.
 */
@ConfigurationProperties(prefix = "app.kyc.face")
public record FaceVerificationProperties(
        String provider,
        OnnxProperties onnx
) {
    public FaceVerificationProperties {
        provider = (provider == null || provider.isBlank()) ? "onnx" : provider.strip().toLowerCase();
        onnx = onnx == null ? OnnxProperties.defaults() : onnx;
    }

    public record OnnxProperties(
            String yunetPath,
            String sfacePath,
            double cosineThreshold,
            float scoreThreshold,
            float nmsThreshold,
            int maxDetectSize,
            int intraOpThreads
    ) {
        public static final String DEFAULT_YUNET_PATH = "models/face_detection_yunet_2023mar.onnx";
        public static final String DEFAULT_SFACE_PATH = "models/face_recognition_sface_2021dec.onnx";
        public static final double DEFAULT_COSINE_THRESHOLD = 0.40;
        public static final float DEFAULT_SCORE_THRESHOLD = 0.60f;
        public static final float DEFAULT_NMS_THRESHOLD = 0.30f;
        public static final int DEFAULT_MAX_DETECT_SIZE = 640;
        public static final int DEFAULT_INTRA_OP_THREADS = 2;

        public OnnxProperties {
            yunetPath = (yunetPath == null || yunetPath.isBlank()) ? DEFAULT_YUNET_PATH : yunetPath.strip();
            sfacePath = (sfacePath == null || sfacePath.isBlank()) ? DEFAULT_SFACE_PATH : sfacePath.strip();
            if (!Double.isFinite(cosineThreshold) || cosineThreshold <= 0.0 || cosineThreshold >= 1.0) {
                cosineThreshold = DEFAULT_COSINE_THRESHOLD;
            }
            if (!Float.isFinite(scoreThreshold) || scoreThreshold <= 0.0f || scoreThreshold >= 1.0f) {
                scoreThreshold = DEFAULT_SCORE_THRESHOLD;
            }
            if (!Float.isFinite(nmsThreshold) || nmsThreshold <= 0.0f || nmsThreshold >= 1.0f) {
                nmsThreshold = DEFAULT_NMS_THRESHOLD;
            }
            if (maxDetectSize < 160 || maxDetectSize > 2048) {
                maxDetectSize = DEFAULT_MAX_DETECT_SIZE;
            }
            if (intraOpThreads < 1 || intraOpThreads > 8) {
                intraOpThreads = DEFAULT_INTRA_OP_THREADS;
            }
        }

        public static OnnxProperties defaults() {
            return new OnnxProperties(
                    DEFAULT_YUNET_PATH,
                    DEFAULT_SFACE_PATH,
                    DEFAULT_COSINE_THRESHOLD,
                    DEFAULT_SCORE_THRESHOLD,
                    DEFAULT_NMS_THRESHOLD,
                    DEFAULT_MAX_DETECT_SIZE,
                    DEFAULT_INTRA_OP_THREADS
            );
        }
    }
}
