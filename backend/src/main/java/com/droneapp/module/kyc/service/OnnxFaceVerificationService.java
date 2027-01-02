package com.droneapp.module.kyc.service;

import ai.onnxruntime.NodeInfo;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OnnxValue;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtLoggingLevel;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;
import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.service.YuNetPostProcessor.FaceDetection;
import com.droneapp.shared.config.FaceVerificationProperties;
import com.droneapp.shared.exception.ApiException;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.awt.image.BufferedImage;
import java.nio.FloatBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.DoubleSupplier;

/**
 * Local biometric face verification powered by ONNX Runtime Java:
 * YuNet ({@code face_detection_yunet_2023mar.onnx}) for detection + 5 landmarks,
 * Umeyama 5-point similarity alignment in pure Java, and
 * SFace ({@code face_recognition_sface_2021dec.onnx}) for 128-d embedding cosine similarity.
 *
 * <p>Singleton bean optimized for low-memory containers (512MB RAM):
 * sessions are created once, thread-capped, and closed in {@link #close()};
 * every {@link OnnxTensor} and {@link OrtSession.Result} is closed via try-with-resources.
 */
@Service
@ConditionalOnProperty(prefix = "app.kyc.face", name = "provider", havingValue = "onnx", matchIfMissing = true)
public class OnnxFaceVerificationService implements FaceVerificationService {
    private static final Logger log = LoggerFactory.getLogger(OnnxFaceVerificationService.class);

    private final FaceVerificationProperties.OnnxProperties config;
    private final OrtEnvironment env;
    private final OrtSession yunetSession;
    private final OrtSession sfaceSession;
    private final String yunetInputName;
    private final String sfaceInputName;
    private final int yunetExpectedWidth;
    private final int yunetExpectedHeight;

    @Autowired
    public OnnxFaceVerificationService(FaceVerificationProperties properties) {
        this(properties.onnx());
    }

    OnnxFaceVerificationService(FaceVerificationProperties.OnnxProperties config) {
        this.config = config;
        Path yunetFile = resolveModelPath(config.yunetPath());
        Path sfaceFile = resolveModelPath(config.sfacePath());

        if (yunetFile == null || sfaceFile == null) {
            log.warn("face.onnx models not found (yunet={}, sface={}). Run backend/scripts/download-face-models.ps1 "
                    + "or switch app.kyc.face.provider=gemini. Face verification will fall back to manual review.",
                    config.yunetPath(), config.sfacePath());
            this.env = null;
            this.yunetSession = null;
            this.sfaceSession = null;
            this.yunetInputName = null;
            this.sfaceInputName = null;
            this.yunetExpectedWidth = config.maxDetectSize();
            this.yunetExpectedHeight = config.maxDetectSize();
            return;
        }

        OrtEnvironment ortEnv = null;
        OrtSession ySession = null;
        OrtSession sSession = null;
        String yInput = null;
        String sInput = null;
        int expW = config.maxDetectSize();
        int expH = config.maxDetectSize();
        try {
            ortEnv = OrtEnvironment.getEnvironment(OrtLoggingLevel.ORT_LOGGING_LEVEL_ERROR, "agri-drone-face");
            try (OrtSession.SessionOptions opts = new OrtSession.SessionOptions()) {
                opts.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_ERROR);
                opts.setIntraOpNumThreads(config.intraOpThreads());
                opts.setInterOpNumThreads(1);
                opts.setMemoryPatternOptimization(true);
                opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.BASIC_OPT);

                ySession = ortEnv.createSession(yunetFile.toAbsolutePath().toString(), opts);
                sSession = ortEnv.createSession(sfaceFile.toAbsolutePath().toString(), opts);
            }
            yInput = ySession.getInputNames().iterator().next();
            sInput = sSession.getInputNames().iterator().next();

            NodeInfo yunetInputInfo = ySession.getInputInfo().get(yInput);
            if (yunetInputInfo != null && yunetInputInfo.getInfo() instanceof TensorInfo ti) {
                long[] shape = ti.getShape();
                if (shape != null && shape.length == 4) {
                    if (shape[2] > 0) {
                        expH = (int) shape[2];
                    }
                    if (shape[3] > 0) {
                        expW = (int) shape[3];
                    }
                }
            }
            logSessionMeta("yunet", yunetFile, ySession);
            logSessionMeta("sface", sfaceFile, sSession);
        } catch (Exception | LinkageError ex) {
            closeQuietly(ySession);
            closeQuietly(sSession);
            log.warn("face.onnx failed to initialize ONNX Runtime (missing native DLL or corrupt model): {}. "
                    + "Face verification will fall back to manual review.", ex.getMessage());
            this.env = null;
            this.yunetSession = null;
            this.sfaceSession = null;
            this.yunetInputName = null;
            this.sfaceInputName = null;
            this.yunetExpectedWidth = config.maxDetectSize();
            this.yunetExpectedHeight = config.maxDetectSize();
            return;
        }

        this.env = ortEnv;
        this.yunetSession = ySession;
        this.sfaceSession = sSession;
        this.yunetInputName = yInput;
        this.sfaceInputName = sInput;
        this.yunetExpectedWidth = expW;
        this.yunetExpectedHeight = expH;
    }

    @PreDestroy
    public void close() {
        closeQuietly(yunetSession);
        closeQuietly(sfaceSession);
    }

    @Override
    public boolean isConfigured() {
        return yunetSession != null && sfaceSession != null;
    }

    @Override
    public KycAiDtos.FaceCompareResult compareFaces(
            byte[] idCardBytes,
            String idCardMime,
            byte[] selfieBytes,
            String selfieMime) {
        if (!isConfigured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "FACE_MODEL_NOT_CONFIGURED",
                    "Mô hình sinh trắc học khuôn mặt chưa được cài đặt trên máy chủ.");
        }
        if (idCardBytes == null || idCardBytes.length == 0
                || selfieBytes == null || selfieBytes.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FACE_IMAGES",
                    "Cần cung cấp đầy đủ ảnh CCCD mặt trước và ảnh Selfie.");
        }

        long startNs = System.nanoTime();
        BufferedImage idImg = FaceImageProcessor.readUprightImage(idCardBytes);
        BufferedImage selfieImg = FaceImageProcessor.readUprightImage(selfieBytes);

        List<FaceDetection> idFaces = detectFaces(idImg);
        List<FaceDetection> selfieFaces = detectFaces(selfieImg);

        double[] cosineHolder = new double[]{Double.NaN};
        KycAiDtos.FaceCompareResult result = evaluateDetections(
                idFaces,
                selfieFaces,
                config.cosineThreshold(),
                () -> {
                    FaceDetection bestId = selectBestIdCardFace(idFaces);
                    FaceDetection singleSelfie = selfieFaces.getFirst();
                    BufferedImage alignedId = FaceImageProcessor.alignFace112(idImg, bestId.landmarks());
                    BufferedImage alignedSelfie = FaceImageProcessor.alignFace112(selfieImg, singleSelfie.landmarks());
                    float[] idEmb = extractEmbedding(alignedId);
                    float[] selfieEmb = extractEmbedding(alignedSelfie);
                    double cosine = FaceImageProcessor.cosineSimilarity(idEmb, selfieEmb);
                    cosineHolder[0] = cosine;
                    return cosine;
                });

        long latencyMs = (System.nanoTime() - startNs) / 1_000_000L;
        String cosineStr = Double.isNaN(cosineHolder[0]) ? "n/a" : String.format(Locale.US, "%.4f", cosineHolder[0]);
        log.info("face.verify provider=onnx cosine={} mappedSim={} threshold={} idFaces={} selfieFaces={} latencyMs={} isMatch={}",
                cosineStr, result.similarity(), config.cosineThreshold(),
                idFaces.size(), selfieFaces.size(), latencyMs, result.isMatch());
        return result;
    }

    private List<FaceDetection> detectFaces(BufferedImage img) {
        FaceImageProcessor.YuNetInput input = FaceImageProcessor.prepareYuNetInput(
                img, yunetExpectedWidth, yunetExpectedHeight);
        long[] shape = {1, 3, input.padHeight(), input.padWidth()};

        try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(input.chwBgr()), shape);
             OrtSession.Result output = yunetSession.run(Map.of(yunetInputName, tensor))) {

            Map<Integer, float[]> clsByStride = new HashMap<>();
            Map<Integer, float[]> objByStride = new HashMap<>();
            Map<Integer, float[]> bboxByStride = new HashMap<>();
            Map<Integer, float[]> kpsByStride = new HashMap<>();

            for (int stride : YuNetPostProcessor.STRIDES) {
                clsByStride.put(stride, readFloatOutput(output, "cls_" + stride));
                objByStride.put(stride, readFloatOutput(output, "obj_" + stride));
                bboxByStride.put(stride, readFloatOutput(output, "bbox_" + stride));
                kpsByStride.put(stride, readFloatOutput(output, "kps_" + stride));
            }

            return YuNetPostProcessor.decode(
                    clsByStride, objByStride, bboxByStride, kpsByStride,
                    input.padWidth(), input.padHeight(), input.scale(),
                    img.getWidth(), img.getHeight(),
                    config.scoreThreshold(), config.nmsThreshold());
        } catch (OrtException ex) {
            log.error("face.onnx yunet inference failed", ex);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "FACE_DETECTION_FAILED",
                    "Không thể phát hiện khuôn mặt từ ảnh tải lên. Vui lòng thử lại.");
        }
    }

    private float[] extractEmbedding(BufferedImage aligned112) {
        float[] chwRgb = FaceImageProcessor.toSFaceTensor(aligned112);
        long[] shape = {1, 3, FaceImageProcessor.ALIGNED_SIZE, FaceImageProcessor.ALIGNED_SIZE};

        try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(chwRgb), shape);
             OrtSession.Result output = sfaceSession.run(Map.of(sfaceInputName, tensor))) {
            OnnxValue first = output.get(0);
            if (!(first instanceof OnnxTensor outTensor)) {
                throw new IllegalStateException("Expected SFace output to be an OnnxTensor.");
            }
            FloatBuffer fb = outTensor.getFloatBuffer();
            float[] embedding = new float[fb.remaining()];
            fb.get(embedding);
            return FaceImageProcessor.l2Normalize(embedding);
        } catch (OrtException ex) {
            log.error("face.onnx sface inference failed", ex);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "FACE_EMBEDDING_FAILED",
                    "Không thể trích xuất đặc trưng khuôn mặt. Vui lòng thử lại.");
        }
    }

    private static float[] readFloatOutput(OrtSession.Result output, String name) {
        var opt = output.get(name);
        if (opt.isEmpty() || !(opt.get() instanceof OnnxTensor tensor)) {
            throw new IllegalStateException("Missing expected YuNet output tensor: " + name);
        }
        FloatBuffer fb = tensor.getFloatBuffer();
        float[] arr = new float[fb.remaining()];
        fb.get(arr);
        return arr;
    }

    static FaceDetection selectBestIdCardFace(List<FaceDetection> idFaces) {
        return idFaces.stream()
                .max(Comparator.comparingDouble(d -> d.score() * Math.sqrt(Math.max(1.0f, d.area()))))
                .orElseThrow();
    }

    public static KycAiDtos.FaceCompareResult evaluateDetections(
            List<FaceDetection> idFaces,
            List<FaceDetection> selfieFaces,
            double cosineThreshold,
            DoubleSupplier cosineSupplier) {
        if (idFaces.isEmpty()) {
            return new KycAiDtos.FaceCompareResult(false, 0.0, false,
                    "Không phát hiện khuôn mặt rõ ràng trên ảnh mặt trước CCCD. Vui lòng chụp lại ảnh CCCD rõ nét hơn.");
        }
        if (selfieFaces.isEmpty()) {
            return new KycAiDtos.FaceCompareResult(false, 0.0, false,
                    "Không phát hiện khuôn mặt trong ảnh chân dung. Vui lòng đưa mặt vào giữa khung hình và đủ ánh sáng.");
        }
        if (selfieFaces.size() > 1) {
            return new KycAiDtos.FaceCompareResult(false, 0.0, false,
                    "Phát hiện nhiều hơn 1 khuôn mặt trong ảnh chân dung. Vui lòng chụp lại chỉ có một mình bạn trong khung hình.");
        }
        double cosine = cosineSupplier.getAsDouble();
        return evaluateCosine(cosine, cosineThreshold);
    }

    public static KycAiDtos.FaceCompareResult evaluateCosine(double cosine, double cosineThreshold) {
        boolean isMatch = Double.isFinite(cosine) && cosine >= cosineThreshold;
        double mappedSim = mapCosineToPercent(cosine, cosineThreshold, UserService.AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD);
        String reason = isMatch
                ? String.format(Locale.US, "Khuôn mặt trùng khớp với ảnh CCCD (điểm sinh trắc học %.1f%%).", mappedSim)
                : "Khuôn mặt trên ảnh chân dung chưa khớp với ảnh CCCD. Vui lòng chụp lại rõ mặt, đủ ánh sáng và không bị che khuất.";
        return new KycAiDtos.FaceCompareResult(isMatch, mappedSim, false, reason);
    }

    /**
     * Maps SFace cosine similarity {@code [-1, 1]} to {@code [0, 100]} aligned with
     * {@link UserService#AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD} so that:
     * <ul>
     *   <li>{@code cosine >= cosineThreshold} maps to {@code >= approveThreshold}</li>
     *   <li>{@code cosine < cosineThreshold} maps to {@code < approveThreshold}</li>
     * </ul>
     */
    static double mapCosineToPercent(double cosine, double cosineThreshold, double approveThreshold) {
        if (!Double.isFinite(cosine) || cosine <= 0.0) {
            return 0.0;
        }
        double raw;
        if (cosine < cosineThreshold) {
            raw = (cosine / cosineThreshold) * (approveThreshold - 0.1);
        } else {
            raw = approveThreshold + ((cosine - cosineThreshold) / (1.0 - cosineThreshold)) * (100.0 - approveThreshold);
        }
        return Math.max(0.0, Math.min(100.0, Math.round(raw * 10.0) / 10.0));
    }

    private static Path resolveModelPath(String configured) {
        Path direct = Path.of(configured);
        if (Files.isRegularFile(direct)) {
            return direct;
        }
        if (!direct.isAbsolute()) {
            Path underBackend = Path.of("backend").resolve(direct);
            if (Files.isRegularFile(underBackend)) {
                return underBackend;
            }
        }
        return null;
    }

    private static void logSessionMeta(String name, Path file, OrtSession session) throws OrtException {
        StringBuilder inputs = new StringBuilder();
        for (Map.Entry<String, NodeInfo> e : session.getInputInfo().entrySet()) {
            inputs.append(e.getKey()).append(e.getValue().getInfo()).append(" ");
        }
        StringBuilder outputs = new StringBuilder();
        for (Map.Entry<String, NodeInfo> e : session.getOutputInfo().entrySet()) {
            outputs.append(e.getKey()).append(e.getValue().getInfo()).append(" ");
        }
        log.info("face.onnx loaded model={} path={} inputs=[{}] outputs=[{}]",
                name, file.toAbsolutePath(), inputs.toString().strip(), outputs.toString().strip());
    }

    private static void closeQuietly(OrtSession session) {
        if (session == null) {
            return;
        }
        try {
            session.close();
        } catch (OrtException ex) {
            log.warn("face.onnx failed to close session cleanly: {}", ex.getMessage());
        }
    }
}
