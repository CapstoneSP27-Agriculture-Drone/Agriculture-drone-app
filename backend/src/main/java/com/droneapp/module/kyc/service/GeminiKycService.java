package com.droneapp.module.kyc.service;

import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.shared.config.GeminiProperties;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.imageio.ImageIO;

/**
 * Dịch vụ tích hợp Gemini API (Multimodal, model mặc định gemini-2.5-flash)
 * cho luồng KYC bán tự động (Human-in-the-loop):
 * - OCR có cấu trúc (Structured JSON Output) 5 loại giấy tờ
 * - Đối chiếu khuôn mặt CCCD mặt trước vs Selfie kèm phát hiện gian lận
 */
@Service
public class GeminiKycService {
    private static final Logger log = LoggerFactory.getLogger(GeminiKycService.class);

    private final GeminiProperties properties;
    private final ObjectStorage storage;
    private final UserRepository users;
    private final AuditLogRepository auditLogs;
    private final ObjectMapper json;
    private final Clock clock;
    private final HttpClient http;

    @Autowired
    public GeminiKycService(GeminiProperties properties,
                            ObjectStorage storage,
                            UserRepository users,
                            AuditLogRepository auditLogs,
                            ObjectMapper json,
                            Clock clock) {
        this(properties, storage, users, auditLogs, json, clock,
                HttpClient.newBuilder().connectTimeout(properties.timeout()).build());
    }

    public GeminiKycService(GeminiProperties properties,
                            ObjectStorage storage,
                            UserRepository users,
                            AuditLogRepository auditLogs,
                            ObjectMapper json,
                            Clock clock,
                            HttpClient http) {
        this.properties = properties;
        this.storage = storage;
        this.users = users;
        this.auditLogs = auditLogs;
        this.json = json;
        this.clock = clock;
        this.http = http;
    }

    public boolean isConfigured() {
        return properties.isConfigured();
    }

    public KycAiDtos.OcrDocumentResult extractDocumentFromStorage(Actor actor, String rawStorageKey,
                                                                  KycDocType expectedDocType) {
        String key = validateStorageAccess(actor, rawStorageKey);
        var stored = storage.get(ObjectStorage.Visibility.PRIVATE, key)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "DOCUMENT_NOT_FOUND",
                        "Không tìm thấy tệp giấy tờ trong kho bảo mật."));
        return extractDocumentData(stored.bytes(), stored.contentType(), expectedDocType);
    }

    public KycAiDtos.FaceCompareResult compareFacesFromStorage(Actor actor, String rawCccdFrontKey,
                                                               String rawSelfieKey) {
        String cccdKey = validateStorageAccess(actor, rawCccdFrontKey);
        String selfieKey = validateStorageAccess(actor, rawSelfieKey);

        var cccdObj = storage.get(ObjectStorage.Visibility.PRIVATE, cccdKey)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CCCD_IMAGE_NOT_FOUND",
                        "Không tìm thấy ảnh CCCD mặt trước."));
        var selfieObj = storage.get(ObjectStorage.Visibility.PRIVATE, selfieKey)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SELFIE_IMAGE_NOT_FOUND",
                        "Không tìm thấy ảnh chân dung Selfie."));

        return compareFaces(cccdObj.bytes(), cccdObj.contentType(), selfieObj.bytes(), selfieObj.contentType());
    }

    /**
     * Phân tích tổng hợp hồ sơ KYC bán tự động (Human-in-the-loop):
     * - OCR CCCD mặt trước + các giấy tờ bổ sung
     * - Đối chiếu khuôn mặt CCCD mặt trước vs Selfie
     * - Tính điểm overallConfidence và gợi ý duyệt cho quản trị viên + ghi AuditLog.
     */
    public KycAiDtos.SubmissionVerificationResponse verifySubmission(Actor actor,
                                                                     KycAiDtos.VerifySubmissionRequest request) {
        KycAiDtos.FaceCompareResult face = compareFacesFromStorage(
                actor, request.cccdFrontKey(), request.selfieKey());

        List<KycAiDtos.DocumentAnalysisEntry> entries = new ArrayList<>();
        KycAiDtos.OcrDocumentResult cccdFrontOcr = extractDocumentFromStorage(
                actor, request.cccdFrontKey(), KycDocType.CCCD_FRONT);
        entries.add(new KycAiDtos.DocumentAnalysisEntry(KycDocType.CCCD_FRONT, request.cccdFrontKey().strip(), cccdFrontOcr));

        if (request.additionalDocuments() != null) {
            for (var item : request.additionalDocuments()) {
                var ocr = extractDocumentFromStorage(actor, item.storageKey(), item.expectedDocType());
                entries.add(new KycAiDtos.DocumentAnalysisEntry(item.expectedDocType(), item.storageKey().strip(), ocr));
            }
        }

        List<String> flags = new ArrayList<>();
        if (face.isBothImgIDCard()) {
            flags.add("Nghi vấn gian lận: cả 2 ảnh đều là ảnh CCCD.");
        }
        if (!face.isMatch() || face.similarity() < 75.0) {
            flags.add("Độ khớp khuôn mặt thấp (" + Math.round(face.similarity()) + "%): " + safeText(face.reason()));
        }

        double docScoreSum = 0;
        for (var entry : entries) {
            docScoreSum += clampScore(entry.ocr().ocrConfidence());
            if (!entry.ocr().isValidFormat()) {
                flags.add(entry.docType().vietnameseLabel() + " không đạt: " + safeText(entry.ocr().validationError()));
            }
        }
        double avgDocConfidence = entries.isEmpty() ? 0 : (docScoreSum / entries.size());
        double overallConfidence = Math.round(((avgDocConfidence * 0.6) + (clampScore(face.similarity()) * 0.4)) * 10.0) / 10.0;

        String recommendation;
        if (face.isBothImgIDCard() || (!face.isMatch() && face.similarity() < 50.0)) {
            recommendation = "RECOMMEND_REJECT";
        } else if (flags.isEmpty() && overallConfidence >= 85.0) {
            recommendation = "RECOMMEND_APPROVE";
        } else {
            recommendation = "NEEDS_MANUAL_REVIEW";
        }

        recordAiAudit(actor, overallConfidence, recommendation, flags);
        return new KycAiDtos.SubmissionVerificationResponse(face, entries, overallConfidence, recommendation, flags);
    }

    /**
     * A. OCR & kiểm tra hợp lệ từng loại giấy tờ bằng Gemini 2.5 Flash Structured JSON Output.
     */
    public KycAiDtos.OcrDocumentResult extractDocumentData(byte[] fileBytes,
                                                           String mimeType,
                                                           KycDocType expectedDocType) {
        ensureConfigured();
        Objects.requireNonNull(expectedDocType, "expectedDocType is required");
        if (fileBytes == null || fileBytes.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_DOCUMENT", "Dữ liệu ảnh giấy tờ bị trống.");
        }

        String prompt = buildExtractDocumentPrompt(expectedDocType);
        List<Map<String, Object>> parts = List.of(
                Map.of("text", prompt),
                inlineImagePart(fileBytes, mimeType)
        );
        String rawJson = callGeminiJson(parts, buildOcrResponseSchema());
        try {
            KycAiDtos.OcrDocumentResult parsed = json.readValue(rawJson, KycAiDtos.OcrDocumentResult.class);
            boolean isCccd = expectedDocType == KycDocType.CCCD_FRONT || expectedDocType == KycDocType.CCCD_BACK;
            String normalizedDocNo = isCccd
                    ? KycFieldMatcher.normalizeOcrIdNumber(parsed.documentNumber())
                    : trimToNull(parsed.documentNumber());
            String normalizedName = KycFieldMatcher.cleanOcrName(parsed.fullName());
            return new KycAiDtos.OcrDocumentResult(
                    parsed.isValidFormat(),
                    trimToNull(parsed.validationError()),
                    clampScore(parsed.ocrConfidence()),
                    normalizedDocNo,
                    normalizedName,
                    KycFieldMatcher.normalizeIsoDateString(parsed.dateOfBirth()),
                    KycFieldMatcher.normalizeIsoDateString(parsed.issueDate()),
                    KycFieldMatcher.normalizeIsoDateString(parsed.expiryDate()),
                    trimToNull(parsed.droneModel()),
                    trimToNull(parsed.trackingDeviceId()),
                    trimToNull(parsed.permitAreaDescription())
            );
        } catch (JsonProcessingException ex) {
            log.warn("gemini.ocr parse failed raw={}", rawJson);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_RESPONSE_PARSE_ERROR",
                    "Không thể đọc dữ liệu từ ảnh giấy tờ. Vui lòng chụp lại ảnh rõ nét hơn.");
        }
    }

    /**
     * B. Đối chiếu khuôn mặt trên ảnh CCCD mặt trước với ảnh chân dung Selfie trong 1 request duy nhất.
     */
    public KycAiDtos.FaceCompareResult compareFaces(byte[] cccdFrontBytes,
                                                    String cccdMimeType,
                                                    byte[] selfieBytes,
                                                    String selfieMimeType) {
        ensureConfigured();
        if (cccdFrontBytes == null || cccdFrontBytes.length == 0
                || selfieBytes == null || selfieBytes.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FACE_IMAGES",
                    "Cần cung cấp đầy đủ ảnh CCCD mặt trước và ảnh Selfie.");
        }

        String prompt = buildCompareFacesPrompt();
        byte[] cccdPortraitCrop = cropCccdPortraitRegion(cccdFrontBytes);
        List<Map<String, Object>> parts = new ArrayList<>();
        parts.add(Map.of("text", prompt));
        parts.add(Map.of("text", "=== ẢNH 1: TOÀN BỘ THẺ CCCD MẶT TRƯỚC ==="));
        parts.add(inlineImagePart(cccdFrontBytes, cccdMimeType));
        if (cccdPortraitCrop != null) {
            parts.add(Map.of("text", "=== ẢNH 1B: CẬN CẢNH KHUÔN MẶT CẮT TỪ THẺ CCCD (SO SÁNH TRỰC TIẾP VỚI ẢNH 2) ==="));
            parts.add(inlineImagePart(cccdPortraitCrop, "image/jpeg"));
        }
        parts.add(Map.of("text", "=== ẢNH 2: ẢNH CHÂN DUNG SELFIE CẦN ĐỐI CHIẾU ==="));
        parts.add(inlineImagePart(selfieBytes, selfieMimeType));

        String rawJson = callGeminiJson(parts, buildFaceCompareResponseSchema());
        try {
            JsonNode node = json.readTree(rawJson);
            boolean rawMatch = node.path("isMatch").asBoolean(false);
            double similarity = clampScore(node.path("similarity").asDouble(0.0));
            boolean bothIdCard = node.path("isBothImgIDCard").asBoolean(false);
            boolean samePersonBiology = node.path("sameGenderAndAge").asBoolean(true);
            double eyeScore = clampScore(node.path("eyeScore").asDouble(similarity));
            double noseScore = clampScore(node.path("noseScore").asDouble(similarity));
            double mouthScore = clampScore(node.path("mouthScore").asDouble(similarity));
            double jawScore = clampScore(node.path("jawFaceShapeScore").asDouble(similarity));
            double eyebrowScore = clampScore(node.path("eyebrowScore").asDouble(similarity));
            String differences = trimToNull(node.path("majorDifferences").asText(null));
            String reason = trimToNull(node.path("reason").asText(null));

            double minPartScore = Math.min(eyeScore, Math.min(noseScore,
                    Math.min(mouthScore, Math.min(jawScore, eyebrowScore))));
            double avgPartScore = (eyeScore + noseScore + mouthScore + jawScore + eyebrowScore) / 5.0;

            boolean hasMajorDiff = differences != null
                    && !differences.equalsIgnoreCase("none")
                    && !differences.equalsIgnoreCase("không có")
                    && !differences.equalsIgnoreCase("không");

            // Nguyên tắc Zero-False-Accept + kiểm từng bộ phận khuôn mặt:
            // Chỉ cần 1 bộ phận lệch rõ (< 82) hoặc trung bình < 88 hoặc tổng < 90 -> TỪ CHỐI NGAY
            boolean match = rawMatch
                    && !bothIdCard
                    && samePersonBiology
                    && !hasMajorDiff
                    && minPartScore >= 82.0
                    && avgPartScore >= 88.0
                    && similarity >= 90.0;

            double effectiveSimilarity = match
                    ? Math.min(similarity, Math.round(avgPartScore * 10.0) / 10.0)
                    : Math.min(similarity, Math.min(minPartScore, 65.0));

            log.info("gemini.face detail model={} match={} sim={} effSim={} parts[eye={},nose={},mouth={},jaw={},brow={}] minPart={} sameBio={} diff={}",
                    properties.model(), match, similarity, effectiveSimilarity,
                    eyeScore, noseScore, mouthScore, jawScore, eyebrowScore,
                    minPartScore, samePersonBiology, differences);

            String finalReason = reason != null
                    ? reason
                    : (hasMajorDiff
                            ? "Phát hiện khác biệt khuôn mặt: " + differences
                            : (match ? "Khuôn mặt khớp với ảnh trên CCCD." : "Khuôn mặt chưa khớp với ảnh trên CCCD."));
            if (!match && hasMajorDiff && reason != null && !reason.toLowerCase().contains("khác")) {
                finalReason = "Khuôn mặt chưa khớp CCCD (" + differences + ").";
            }
            return new KycAiDtos.FaceCompareResult(match, effectiveSimilarity, bothIdCard, finalReason);
        } catch (JsonProcessingException ex) {
            log.warn("gemini.face parse failed raw={}", rawJson);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_RESPONSE_PARSE_ERROR",
                    "Không thể phân tích kết quả đối chiếu khuôn mặt từ hệ thống.");
        }
    }

    /**
     * Cắt vùng ảnh chân dung bên trái thẻ CCCD Việt Nam (x: 2%-38%, y: 18%-94%)
     * để AI nhìn rõ cận cảnh khuôn mặt trên CCCD ngang bằng ảnh selfie.
     */
    private static byte[] cropCccdPortraitRegion(byte[] cccdBytes) {
        try {
            BufferedImage img = ImageIO.read(new ByteArrayInputStream(cccdBytes));
            if (img == null) {
                return null;
            }
            int w = img.getWidth();
            int h = img.getHeight();
            if (w < 200 || h < 120 || w < h) {
                return null;
            }
            int x = Math.max(0, (int) (w * 0.02));
            int y = Math.max(0, (int) (h * 0.18));
            int cw = Math.min(w - x, (int) (w * 0.36));
            int ch = Math.min(h - y, (int) (h * 0.76));
            if (cw < 60 || ch < 60) {
                return null;
            }
            BufferedImage sub = img.getSubimage(x, y, cw, ch);
            BufferedImage rgb = new BufferedImage(cw, ch, BufferedImage.TYPE_INT_RGB);
            var g = rgb.createGraphics();
            g.drawImage(sub, 0, 0, null);
            g.dispose();
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(rgb, "jpg", baos);
            return baos.toByteArray();
        } catch (Exception ex) {
            return null;
        }
    }

    private String callGeminiJson(List<Map<String, Object>> parts, Map<String, Object> responseSchema) {
        Map<String, Object> generationConfig = new LinkedHashMap<>();
        generationConfig.put("responseMimeType", "application/json");
        generationConfig.put("temperature", 0.0);
        if (responseSchema != null) {
            generationConfig.put("responseSchema", responseSchema);
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("contents", List.of(Map.of("role", "user", "parts", parts)));
        body.put("generationConfig", generationConfig);

        String payload;
        try {
            payload = json.writeValueAsString(body);
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "AI_SERIALIZATION_ERROR",
                    "Lỗi chuẩn bị yêu cầu gửi tới Gemini API.");
        }

        String endpoint = resolveGenerateContentEndpoint();
        HttpRequest request = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(properties.timeout())
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", properties.apiKey())
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();

        HttpResponse<String> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (IOException ex) {
            log.error("gemini.request failed: {}", ex.toString());
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_SERVICE_UNAVAILABLE",
                    "Không kết nối được tới dịch vụ xác thực của hệ thống. Vui lòng thử lại sau.");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_SERVICE_UNAVAILABLE",
                    "Yêu cầu phân tích của hệ thống bị gián đoạn.");
        }

        if (response.statusCode() / 100 != 2) {
            log.error("gemini.request error status={} body={}", response.statusCode(), abbreviate(response.body(), 400));
            if (response.statusCode() == 429) {
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AI_RATE_LIMITED",
                        "Hệ thống đang quá tải tạm thời. Vui lòng thử lại sau vài giây.");
            }
            if (response.statusCode() == 401 || response.statusCode() == 403) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_AUTH_FAILED",
                        "Khóa xác thực GEMINI_API_KEY chưa hợp lệ hoặc không có quyền truy cập model " + properties.model() + ".");
            }
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_SERVICE_FAILED",
                    "Dịch vụ xác thực hệ thống trả về lỗi (HTTP " + response.statusCode() + ").");
        }

        return extractCandidateJsonText(response.body());
    }

    private String resolveGenerateContentEndpoint() {
        return properties.baseUrl() + "/models/" + properties.model() + ":generateContent";
    }

    private String extractCandidateJsonText(String responseBody) {
        try {
            JsonNode root = json.readTree(responseBody);
            JsonNode textNode = root.path("candidates").path(0).path("content").path("parts").path(0).path("text");
            String text = textNode.asText("");
            if (text.isBlank()) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_EMPTY_RESPONSE",
                        "Hệ thống không trả về nội dung kết quả.");
            }
            String cleaned = text.strip();
            if (cleaned.startsWith("```")) {
                int firstNewline = cleaned.indexOf('\n');
                if (firstNewline > 0) {
                    cleaned = cleaned.substring(firstNewline + 1);
                }
                if (cleaned.endsWith("```")) {
                    cleaned = cleaned.substring(0, cleaned.length() - 3);
                }
                cleaned = cleaned.strip();
            }
            return cleaned;
        } catch (JsonProcessingException ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_RESPONSE_PARSE_ERROR",
                    "Phản hồi từ Gemini API không đúng định dạng JSON.");
        }
    }

    private String validateStorageAccess(Actor actor, String rawKey) {
        String key = rawKey == null ? "" : rawKey.strip();
        boolean isOwner = StorageKeys.isKycKeyOf(actor.userId(), key);
        boolean isAdmin = actor.role() == Role.ADMIN && StorageKeys.isKycKey(key);
        if (!isOwner && !isAdmin) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN_KYC_DOCUMENT",
                    "Bạn không có quyền chạy phân tích hệ thống trên tài liệu không thuộc tài khoản của mình.");
        }
        return key;
    }

    private void recordAiAudit(Actor actor, double overallConfidence, String recommendation, List<String> flags) {
        UUID actorId = Objects.requireNonNull(actor.userId());
        User user = users.findById(actorId).orElse(null);
        if (user == null) {
            return;
        }
        ActorType actorType = switch (actor.role()) {
            case ADMIN -> ActorType.ADMIN;
            case PARTNER -> ActorType.PARTNER;
            case PILOT -> ActorType.PILOT;
            default -> ActorType.FARMER;
        };
        String newState;
        try {
            newState = json.writeValueAsString(Map.of(
                    "overallConfidence", overallConfidence,
                    "recommendation", recommendation,
                    "flagCount", flags.size()
            ));
        } catch (JsonProcessingException ex) {
            newState = "{}";
        }
        auditLogs.save(new AuditLog(
                user,
                actorType,
                "KYC_AI_VERIFIED",
                "USER_KYC",
                actorId,
                "{}",
                newState,
                flags.isEmpty() ? "Hệ thống kiểm tra đạt" : String.join(" | ", flags),
                null,
                clock.instant()
        ));
    }

    private void ensureConfigured() {
        if (!properties.isConfigured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "GEMINI_NOT_CONFIGURED",
                    "Chưa cấu hình biến môi trường GEMINI_API_KEY trên máy chủ Backend.");
        }
    }

    private static Map<String, Object> inlineImagePart(byte[] bytes, String mimeType) {
        String safeMime = (mimeType == null || mimeType.isBlank()) ? "image/jpeg" : mimeType.strip();
        return Map.of(
                "inline_data", Map.of(
                        "mime_type", safeMime,
                        "data", Base64.getEncoder().encodeToString(bytes)
                )
        );
    }

    private static Map<String, Object> buildOcrResponseSchema() {
        Map<String, Object> props = new LinkedHashMap<>();
        props.put("is_valid_format", Map.of("type", "BOOLEAN"));
        props.put("validation_error", Map.of("type", "STRING", "nullable", true));
        props.put("ocr_confidence", Map.of("type", "NUMBER"));
        props.put("document_number", Map.of("type", "STRING", "nullable", true));
        props.put("full_name", Map.of("type", "STRING", "nullable", true));
        props.put("date_of_birth", Map.of("type", "STRING", "nullable", true));
        props.put("issue_date", Map.of("type", "STRING", "nullable", true));
        props.put("expiry_date", Map.of("type", "STRING", "nullable", true));
        props.put("drone_model", Map.of("type", "STRING", "nullable", true));
        props.put("tracking_device_id", Map.of("type", "STRING", "nullable", true));
        props.put("permit_area_description", Map.of("type", "STRING", "nullable", true));

        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "OBJECT");
        schema.put("properties", props);
        schema.put("required", List.of(
                "is_valid_format", "validation_error", "ocr_confidence",
                "document_number", "full_name", "date_of_birth",
                "issue_date", "expiry_date", "drone_model",
                "tracking_device_id", "permit_area_description"));
        return schema;
    }

    private static Map<String, Object> buildFaceCompareResponseSchema() {
        Map<String, Object> props = new LinkedHashMap<>();
        props.put("sameGenderAndAge", Map.of("type", "BOOLEAN"));
        props.put("eyeScore", Map.of("type", "NUMBER"));
        props.put("noseScore", Map.of("type", "NUMBER"));
        props.put("mouthScore", Map.of("type", "NUMBER"));
        props.put("jawFaceShapeScore", Map.of("type", "NUMBER"));
        props.put("eyebrowScore", Map.of("type", "NUMBER"));
        props.put("majorDifferences", Map.of("type", "STRING", "nullable", true));
        props.put("isBothImgIDCard", Map.of("type", "BOOLEAN"));
        props.put("isMatch", Map.of("type", "BOOLEAN"));
        props.put("similarity", Map.of("type", "NUMBER"));
        props.put("reason", Map.of("type", "STRING"));

        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "OBJECT");
        schema.put("properties", props);
        schema.put("required", List.of(
                "sameGenderAndAge", "eyeScore", "noseScore", "mouthScore",
                "jawFaceShapeScore", "eyebrowScore", "majorDifferences",
                "isBothImgIDCard", "isMatch", "similarity", "reason"));
        return schema;
    }

    private static String buildExtractDocumentPrompt(KycDocType expectedDocType) {
        String specificRules = switch (expectedDocType) {
            case CCCD_FRONT -> """
                    Quy tắc chuyên biệt cho CCCD mặt trước Việt Nam:
                    - "full_name": Đọc chính xác dòng "Họ và tên / Full name" bằng chữ IN HOA CÓ ĐẦY ĐỦ DẤU TIẾNG VIỆT (giữ nguyên dấu sắc, huyền, hỏi, ngã, nặng và các chữ Ă, Â, Đ, Ê, Ô, Ơ, Ư). Nếu tên bị xuống 2 dòng thì nối lại bằng đúng 1 dấu cách. Tuyệt đối KHÔNG lấy nhãn tiêu đề, KHÔNG bỏ dấu, KHÔNG đảo thứ tự từ.
                    - "document_number": Đọc chính xác dãy 12 chữ số ở mục "Số / No." (hoặc 9 chữ số với CMND cũ). Phân biệt cẩn thận số 0 với chữ O, số 1 với I/l, số 5 với S, số 8 với B. Chỉ trả chữ số, không kèm khoảng trắng.
                    - "date_of_birth": Đọc mục "Ngày sinh / Date of birth" (in kiểu DD/MM/YYYY trên thẻ) và chuyển chính xác sang "YYYY-MM-DD" (tuyệt đối không nhầm giữa ngày và tháng).
                    - "expiry_date": Đọc mục "Có giá trị đến / Date of expiry" (DD/MM/YYYY -> YYYY-MM-DD), trả null nếu không có.
                    - Nếu mặt ảnh gửi lên thực chất là mặt sau CCCD, ảnh mờ không đọc rõ số CCCD hoặc họ tên, lóa sáng hay chụp lại màn hình -> đặt "is_valid_format": false và ghi rõ lý do vào "validation_error".
                    - Nếu bất kỳ trường nào quá mờ không chắc chắn -> trả null cho trường đó, tuyệt đối không tự suy đoán.
                    """;
            case CCCD_BACK -> """
                    Quy tắc chuyên biệt cho CCCD mặt sau Việt Nam:
                    - Xác nhận đúng là mặt sau thẻ CCCD/CMND (có đặc điểm nhận dạng / ngày cấp / chip hoặc dãy MRZ 3 dòng). Nếu là mặt trước thì đặt "is_valid_format": false.
                    - "issue_date": Đọc ngày cấp (DD/MM/YYYY -> YYYY-MM-DD), trả null nếu không đọc được.
                    - "full_name", "date_of_birth", "document_number": có thể để null nếu mặt sau không in rõ.
                    """;
            default -> """
                    Quy tắc trích xuất giấy tờ nghiệp vụ bay:
                    - Đọc chính xác số giấy tờ ("document_number"), họ tên ("full_name" giữ đủ dấu tiếng Việt nếu có), ngày cấp ("issue_date") và ngày hết hạn ("expiry_date") chuyển từ DD/MM/YYYY sang "YYYY-MM-DD".
                    - Nếu không có hoặc quá mờ không đọc được trường nào -> trả null, không tự bịa dữ liệu.
                    """;
        };

        return """
                Bạn là chuyên gia thẩm định hồ sơ eKYC cho sàn dịch vụ Drone nông nghiệp tại Việt Nam.
                Hãy kiểm tra kỹ ảnh giấy tờ đính kèm với loại giấy tờ kỳ vọng là: %s (%s).

                Yêu cầu bắt buộc:
                1. Kiểm tra xem ảnh có bị mờ, lóa sáng, mất góc, chụp màn hình lại, hoặc gửi SAI loại giấy tờ so với loại kỳ vọng "%s" hay không.
                   - Nếu không đạt: đặt "is_valid_format": false và ghi rõ lý do bằng tiếng Việt vào "validation_error".
                   - Nếu đạt: đặt "is_valid_format": true và "validation_error": null.
                2. %s
                3. Trả về DUY NHẤT 1 JSON object khớp schema quy định (không kèm markdown hay chữ giải thích ngoài JSON).
                """.formatted(expectedDocType.name(), expectedDocType.vietnameseLabel(), expectedDocType.name(), specificRules);
    }

    private static String buildCompareFacesPrompt() {
        return """
                Bạn là chuyên gia giám định pháp y khuôn mặt eKYC CỰC KỲ NGHIÊM NGẶT (chính sách Zero-False-Accept: tuyệt đối KHÔNG ĐƯỢC duyệt nhầm 2 người khác nhau).
                Bạn nhận được ảnh thẻ CCCD mặt trước (ẢNH 1), ảnh cận cảnh khuôn mặt cắt từ thẻ CCCD (ẢNH 1B, nếu có) và ảnh chân dung selfie (ẢNH 2).

                QUY TRÌNH BẮT BUỘC:
                1. Mặc định giả định ẢNH 1/1B và ẢNH 2 là HAI NGƯỜI KHÁC NHAU (ví dụ 2 bạn trẻ Việt Nam khác nhau). Bạn phải CHỦ ĐỘNG TÌM CÁC ĐIỂM KHÁC BIỆT giữa hai khuôn mặt trước khi kết luận.
                2. Chấm điểm độ giống nhau từ 0 đến 100 cho TỪNG BỘ PHẬN CỐ ĐỊNH riêng biệt (khắt khe, không nương tay):
                   - "eyeScore": hình dáng mắt, độ to/nhỏ, mí mắt, đuôi mắt, khoảng cách giữa 2 mắt.
                   - "noseScore": độ cao sống mũi, độ to/rộng cánh mũi, đầu mũi (đây là đặc điểm rất khó thay đổi; nếu 1 người mũi nhỏ/thon còn 1 người mũi to/rộng -> noseScore <= 45).
                   - "mouthScore": độ dày môi trên/môi dưới, độ rộng khuôn miệng, hình dáng nhân trung.
                   - "jawFaceShapeScore": dáng mặt (dài/nhọn vs tròn/vuông), độ rộng xương hàm, cằm, gò má.
                   - "eyebrowScore": dáng chân mày, độ rậm/mỏng, khoảng cách từ chân mày đến mắt.
                3. Nếu CÓ BẤT KỲ bộ phận cố định nào khác nhau rõ rệt (ví dụ dáng mặt khác, mũi khác, miệng khác hoặc mắt khác):
                   - Ghi rõ các bộ phận khác nhau vào "majorDifferences" bằng tiếng Việt.
                   - BẮT BUỘC đặt "isMatch": false và "similarity" <= 55.
                4. CHỈ đặt "majorDifferences": null, "isMatch": true và "similarity" >= 90 khi TẤT CẢ 5 bộ phận đều khớp rõ ràng (>= 85) và bạn chắc chắn đây là CÙNG MỘT NGƯỜI.
                5. Chống gian lận:
                   - Nếu CẢ 2 ảnh đều là ảnh thẻ CCCD/CMND hoặc ảnh chụp lại thẻ -> "isBothImgIDCard": true, "isMatch": false, "similarity": 0.
                   - Nếu ảnh Selfie chụp lại qua màn hình, quá mờ/lóa hoặc che mặt -> "isMatch": false, "similarity" <= 40.
                6. Trả về DUY NHẤT 1 JSON object khớp schema quy định, không kèm markdown hay văn bản thừa.
                """;
    }

    private static double clampScore(double val) {
        if (!Double.isFinite(val)) return 0.0;
        double normalized = (val > 0.0 && val <= 1.0) ? (val * 100.0) : val;
        return Math.max(0.0, Math.min(100.0, Math.round(normalized * 10.0) / 10.0));
    }

    private static String trimToNull(String raw) {
        if (raw == null) return null;
        String t = raw.strip();
        return t.isEmpty() || "null".equalsIgnoreCase(t) ? null : t;
    }

    private static String safeText(String raw) {
        return raw == null || raw.isBlank() ? "Chưa rõ nguyên nhân" : raw.strip();
    }

    private static String abbreviate(String raw, int maxLen) {
        if (raw == null) return "";
        return raw.length() <= maxLen ? raw : raw.substring(0, maxLen) + "...";
    }
}
