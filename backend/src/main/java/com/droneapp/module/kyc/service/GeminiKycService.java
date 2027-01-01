package com.droneapp.module.kyc.service;

import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.ActorType;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.iam.service.UserService;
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
        List<Map<String, Object>> parts = new ArrayList<>();
        parts.add(Map.of("text", prompt));
        parts.add(Map.of("text", "=== ẢNH 1: ẢNH MẶT TRƯỚC THẺ CCCD ==="));
        parts.add(inlineImagePart(cccdFrontBytes, cccdMimeType));
        parts.add(Map.of("text", "=== ẢNH 2: ẢNH CHÂN DUNG SELFIE CẦN ĐỐI CHIẾU ==="));
        parts.add(inlineImagePart(selfieBytes, selfieMimeType));

        String rawJson = callGeminiJson(parts, buildFaceCompareResponseSchema());
        try {
            JsonNode node = json.readTree(rawJson);
            boolean rawMatch = node.path("isMatch").asBoolean(false);
            double rawSimilarity = node.path("similarity").asDouble(0.0);
            double similarity = normalizeSimilarity(rawSimilarity);
            boolean bothIdCard = node.path("isBothImgIDCard").asBoolean(false);
            boolean samePersonBiology = node.path("sameGenderAndAge").asBoolean(true);
            double eyeScore = normalizeSimilarity(node.path("eyeScore").asDouble(similarity));
            double noseScore = normalizeSimilarity(node.path("noseScore").asDouble(similarity));
            double mouthScore = normalizeSimilarity(node.path("mouthScore").asDouble(similarity));
            double jawScore = normalizeSimilarity(node.path("jawFaceShapeScore").asDouble(similarity));
            double eyebrowScore = normalizeSimilarity(node.path("eyebrowScore").asDouble(similarity));
            String differences = trimToNull(node.path("majorDifferences").asText(null));
            String reason = trimToNull(node.path("reason").asText(null));

            double minCoreScore = Math.min(eyeScore, Math.min(noseScore, Math.min(mouthScore, jawScore)));
            double minPartScore = Math.min(minCoreScore, eyebrowScore);
            double avgPartScore = (eyeScore + noseScore + mouthScore + jawScore + eyebrowScore) / 5.0;
            boolean partsConsistent = minCoreScore >= 70.0 && minPartScore >= 65.0 && avgPartScore >= 75.0;

            boolean match = rawMatch && !bothIdCard && samePersonBiology && partsConsistent;

            double effectiveSimilarity;
            if (bothIdCard) {
                effectiveSimilarity = 0.0;
            } else if (match) {
                effectiveSimilarity = similarity;
            } else if (!samePersonBiology) {
                effectiveSimilarity = Math.min(similarity, 50.0);
            } else if (rawMatch && !partsConsistent) {
                effectiveSimilarity = Math.min(similarity, Math.min(minPartScore, 65.0));
            } else {
                effectiveSimilarity = similarity;
            }

            log.info("gemini.face result model={} rawMatch={} match={} rawSim={} sim={} effSim={} bothIdCard={} threshold={} parts[eye={},nose={},mouth={},jaw={},brow={}] minCore={} avgPart={} sameBio={} diff={} reason={}",
                    properties.model(), rawMatch, match, rawSimilarity, similarity, effectiveSimilarity,
                    bothIdCard, UserService.AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD,
                    eyeScore, noseScore, mouthScore, jawScore, eyebrowScore,
                    minCoreScore, Math.round(avgPartScore * 10.0) / 10.0, samePersonBiology, differences, reason);

            boolean hasRealDiff = isSignificantBiometricDifference(differences);
            String finalReason;
            if (bothIdCard) {
                finalReason = reason != null ? reason : "Cả hai ảnh đều là ảnh thẻ CCCD, vui lòng chụp ảnh chân dung thật.";
            } else if (match) {
                finalReason = reason != null ? reason : "Khuôn mặt khớp với ảnh trên CCCD.";
            } else if (rawMatch && !partsConsistent) {
                finalReason = hasRealDiff
                        ? "Khuôn mặt chưa khớp đủ chắc chắn với ảnh trên CCCD (" + differences + ")."
                        : "Khuôn mặt chưa khớp đủ chắc chắn với ảnh trên CCCD.";
            } else {
                finalReason = reason != null
                        ? reason
                        : (hasRealDiff
                                ? "Phát hiện khác biệt khuôn mặt: " + differences
                                : "Khuôn mặt chưa khớp với ảnh trên CCCD.");
            }
            return new KycAiDtos.FaceCompareResult(match, effectiveSimilarity, bothIdCard, finalReason);
        } catch (JsonProcessingException ex) {
            log.warn("gemini.face parse failed raw={}", rawJson);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_RESPONSE_PARSE_ERROR",
                    "Không thể phân tích kết quả đối chiếu khuôn mặt từ hệ thống.");
        }
    }

    private static boolean isSignificantBiometricDifference(String differences) {
        if (differences == null) {
            return false;
        }
        String d = differences.strip().toLowerCase(java.util.Locale.ROOT);
        if (d.isEmpty() || d.equals("none") || d.equals("n/a")
                || d.equals("không") || d.equals("không có")) {
            return false;
        }
        return !d.startsWith("không có ")
                && !d.startsWith("không phát hiện")
                && !d.startsWith("không đáng kể")
                && !d.startsWith("không thấy")
                && !d.startsWith("chỉ khác")
                && !d.startsWith("khác biệt nhỏ")
                && !d.startsWith("chỉ do");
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
                Bạn là chuyên gia xác thực sinh trắc học khuôn mặt eKYC cho sàn dịch vụ Drone nông nghiệp tại Việt Nam.
                Bạn nhận được 2 ảnh:
                - ẢNH 1: Ảnh mặt trước thẻ CCCD (tập trung quan sát chân dung in bên trái thẻ; bỏ qua nền bàn, viền thẻ hoặc bàn tay cầm thẻ).
                - ẢNH 2: Ảnh chân dung selfie trực tiếp cần đối chiếu.

                NGUYÊN TẮC ĐÁNH GIÁ CÂN BẰNG & CHÍNH XÁC:
                1. Phân tích các đặc điểm sinh trắc học ổn định của khuôn mặt theo thang điểm 0–100 (TUYỆT ĐỐI dùng thang 0–100, KHÔNG dùng 0–1):
                   - "jawFaceShapeScore": cấu trúc khung xương hàm, gò má, độ rộng mặt và dáng cằm.
                   - "eyeScore": khoảng cách giữa 2 mắt, dáng mắt, mí mắt và đuôi mắt.
                   - "noseScore": sống mũi, độ rộng cánh mũi và hình dáng đầu mũi.
                   - "mouthScore": hình dáng miệng, độ dày môi trên/môi dưới và nhân trung.
                   - "eyebrowScore": dáng chân mày và tỷ lệ khoảng cách trán–mũi–cằm.
                2. BỎ QUA các yếu tố thay đổi tự nhiên giữa ảnh thẻ CCCD cũ/in phẳng và ảnh selfie thực tế:
                   - Chênh lệch ánh sáng, màu sắc, độ tương phản, độ nét/mờ nhẹ của ảnh in trên thẻ.
                   - Kiểu tóc, râu, trang điểm nhẹ, đeo hoặc tháo kính.
                   - Tuổi tác chênh lệch vài năm, thay đổi cân nặng nhẹ, biểu cảm nhẹ (mỉm cười/nghiêm túc) hoặc góc nghiêng nhẹ của đầu.
                3. Xác định "sameGenderAndAge": đặt `true` nếu giới tính và độ tuổi của 2 ảnh hợp lý là cùng một người (cho phép chênh lệch tự nhiên vài năm); đặt `false` nếu rõ ràng khác giới tính hoặc chênh lệch thế hệ bất hợp lý.
                4. RÀNG BUỘC NHẤT QUÁN BẮT BUỘC giữa "isMatch", "similarity", "majorDifferences" và "reason":
                   - Nếu kết luận là CÙNG MỘT NGƯỜI:
                     + "isMatch": true
                     + "similarity": chấm từ 85 đến 98 phản ánh đúng mức độ tin cậy (TUYỆT ĐỐI KHÔNG khẳng định cùng một người trong "reason" nhưng lại chấm "similarity" thấp dưới 85).
                     + "majorDifferences": null (KHÔNG ghi câu kiểu "Không có khác biệt lớn..." vào trường này).
                     + "reason": giải thích ngắn gọn bằng tiếng Việt các đặc điểm sinh trắc học trùng khớp.
                   - Nếu KHÔNG ĐỦ CHẮC CHẮN (ảnh quá mờ, tối, lóa, che mặt hoặc góc nghiêng quá lớn):
                     + "isMatch": false
                     + "similarity": chấm từ 60 đến 80.
                     + "reason": nêu rõ lý do khó xác định để người dùng chụp lại ảnh rõ hơn.
                   - Nếu là HAI NGƯỜI KHÁC NHAU rõ rệt về cấu trúc sinh trắc học (hoặc "sameGenderAndAge": false):
                     + "isMatch": false
                     + "similarity": <= 55.
                     + "majorDifferences": liệt kê cụ thể các bộ phận cấu trúc khác nhau rõ rệt.
                     + "reason": giải thích ngắn gọn lý do không khớp.
                5. Kiểm tra chống gian lận ("isBothImgIDCard"):
                   - "isBothImgIDCard": CHỈ đặt `true` khi CẢ HAI ẢNH đều là ảnh chụp thẻ giấy tờ vật lý (CCCD/CMND/GPLX); đồng thời đặt "isMatch": false, "similarity": 0.
                   - TUYỆT ĐỐI KHÔNG đặt "isBothImgIDCard": true nếu ẢNH 2 là ảnh selfie khuôn mặt người thật (kể cả khi chụp trong nhà, phông nền tường trơn, hoặc người dùng đang cầm thẻ).
                   - Nếu ẢNH 2 rõ ràng là ảnh chụp lại qua màn hình thiết bị khác, ảnh in trên giấy, hoặc mặt bị che khuất nghiêm trọng -> "isMatch": false, "similarity": <= 40.
                6. Trả về DUY NHẤT 1 JSON object khớp schema quy định, không kèm markdown hay văn bản thừa.
                """;
    }

    public static double normalizeSimilarity(double val) {
        if (!Double.isFinite(val)) return 0.0;
        double normalized = (val > 0.0 && val <= 1.0) ? (val * 100.0) : val;
        return Math.max(0.0, Math.min(100.0, Math.round(normalized * 10.0) / 10.0));
    }

    private static double clampScore(double val) {
        return normalizeSimilarity(val);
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
