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
        String rawJson = callGeminiJson(parts);
        try {
            KycAiDtos.OcrDocumentResult parsed = json.readValue(rawJson, KycAiDtos.OcrDocumentResult.class);
            return new KycAiDtos.OcrDocumentResult(
                    parsed.isValidFormat(),
                    trimToNull(parsed.validationError()),
                    clampScore(parsed.ocrConfidence()),
                    trimToNull(parsed.documentNumber()),
                    trimToNull(parsed.fullName()),
                    trimToNull(parsed.issueDate()),
                    trimToNull(parsed.expiryDate()),
                    trimToNull(parsed.droneModel()),
                    trimToNull(parsed.trackingDeviceId()),
                    trimToNull(parsed.permitAreaDescription())
            );
        } catch (JsonProcessingException ex) {
            log.warn("gemini.ocr parse failed raw={}", rawJson);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_RESPONSE_PARSE_ERROR",
                    "Không thể đọc dữ liệu JSON từ Gemini OCR. Vui lòng thử chụp lại ảnh rõ hơn.");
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
        List<Map<String, Object>> parts = List.of(
                Map.of("text", prompt),
                inlineImagePart(cccdFrontBytes, cccdMimeType),
                inlineImagePart(selfieBytes, selfieMimeType)
        );
        String rawJson = callGeminiJson(parts);
        try {
            KycAiDtos.FaceCompareResult parsed = json.readValue(rawJson, KycAiDtos.FaceCompareResult.class);
            boolean match = parsed.isMatch() && !parsed.isBothImgIDCard();
            return new KycAiDtos.FaceCompareResult(
                    match,
                    clampScore(parsed.similarity()),
                    parsed.isBothImgIDCard(),
                    trimToNull(parsed.reason()) != null
                            ? parsed.reason().strip()
                            : (match ? "Khuôn mặt khớp với ảnh trên CCCD." : "Khuôn mặt chưa khớp với ảnh trên CCCD.")
            );
        } catch (JsonProcessingException ex) {
            log.warn("gemini.face parse failed raw={}", rawJson);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_RESPONSE_PARSE_ERROR",
                    "Không thể phân tích kết quả đối chiếu khuôn mặt từ Gemini AI.");
        }
    }

    private String callGeminiJson(List<Map<String, Object>> parts) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("contents", List.of(Map.of("role", "user", "parts", parts)));
        body.put("generationConfig", Map.of(
                "responseMimeType", "application/json",
                "temperature", 0.1
        ));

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
                    "Không kết nối được tới dịch vụ Gemini AI. Vui lòng thử lại sau.");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_SERVICE_UNAVAILABLE",
                    "Yêu cầu phân tích AI bị gián đoạn.");
        }

        if (response.statusCode() / 100 != 2) {
            log.error("gemini.request error status={} body={}", response.statusCode(), abbreviate(response.body(), 400));
            if (response.statusCode() == 429) {
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AI_RATE_LIMITED",
                        "Hệ thống AI đang quá tải tạm thời. Vui lòng thử lại sau vài giây.");
            }
            if (response.statusCode() == 401 || response.statusCode() == 403) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_AUTH_FAILED",
                        "Khóa xác thực GEMINI_API_KEY chưa hợp lệ hoặc không có quyền truy cập model " + properties.model() + ".");
            }
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_SERVICE_FAILED",
                    "Dịch vụ Gemini AI trả về lỗi (HTTP " + response.statusCode() + ").");
        }

        return extractCandidateJsonText(response.body());
    }

    private String resolveGenerateContentEndpoint() {
        String base = properties.baseUrl();
        // Vertex AI Express Mode keys bắt đầu bằng "AQ." dùng global endpoint aiplatform.googleapis.com
        if (properties.apiKey().startsWith("AQ.")
                && "https://generativelanguage.googleapis.com/v1beta".equals(base)) {
            return "https://aiplatform.googleapis.com/v1/publishers/google/models/"
                    + properties.model() + ":generateContent";
        }
        return base + "/models/" + properties.model() + ":generateContent";
    }

    private String extractCandidateJsonText(String responseBody) {
        try {
            JsonNode root = json.readTree(responseBody);
            JsonNode textNode = root.path("candidates").path(0).path("content").path("parts").path(0).path("text");
            String text = textNode.asText("");
            if (text.isBlank()) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_EMPTY_RESPONSE",
                        "Gemini AI không trả về nội dung kết quả.");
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
                    "Bạn không có quyền chạy phân tích AI trên tài liệu không thuộc tài khoản của mình.");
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
                flags.isEmpty() ? "AI kiểm tra đạt" : String.join(" | ", flags),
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

    private static String buildExtractDocumentPrompt(KycDocType expectedDocType) {
        return """
                Bạn là chuyên gia thẩm định hồ sơ eKYC cho sàn dịch vụ Drone nông nghiệp tại Việt Nam.
                Hãy kiểm tra kỹ ảnh giấy tờ đính kèm với loại giấy tờ kỳ vọng là: %s (%s).

                Yêu cầu bắt buộc:
                1. Kiểm tra xem ảnh có bị mờ, lóa sáng, mất góc, chụp màn hình lại, hoặc gửi SAI loại giấy tờ so với loại kỳ vọng "%s" hay không.
                   - Nếu không đạt: đặt "is_valid_format": false và ghi rõ lý do bằng tiếng Việt vào "validation_error".
                   - Nếu đạt: đặt "is_valid_format": true và "validation_error": null.
                2. Trích xuất chính xác thông tin trên giấy tờ. Các ngày tháng phải chuẩn hóa về định dạng "YYYY-MM-DD" (nếu không có hoặc không đọc được thì trả về null).
                3. Trả về DUY NHẤT 1 JSON object khớp chính xác schema sau (không kèm markdown hay chữ giải thích ngoài JSON):
                {
                  "is_valid_format": true,
                  "validation_error": null,
                  "ocr_confidence": 95.5,
                  "document_number": "Số CCCD / Số bằng / Số đăng ký / Số phép bay hoặc null",
                  "full_name": "Họ và tên hoặc null",
                  "issue_date": "YYYY-MM-DD hoặc null",
                  "expiry_date": "YYYY-MM-DD hoặc null",
                  "drone_model": "Dòng máy bay (chỉ điền nếu là DRONE_REG, ngược lại null)",
                  "tracking_device_id": "Mã thiết bị quản lý bay (chỉ điền nếu là DRONE_REG, ngược lại null)",
                  "permit_area_description": "Khu vực cấp phép bay (chỉ điền nếu là FLIGHT_PERMIT, ngược lại null)"
                }
                """.formatted(expectedDocType.name(), expectedDocType.vietnameseLabel(), expectedDocType.name());
    }

    private static String buildCompareFacesPrompt() {
        return """
                Bạn là chuyên gia xác thực khuôn mặt chống gian lận (eKYC) cho sàn dịch vụ Drone nông nghiệp.
                Ảnh thứ nhất là ảnh CCCD mặt trước (CCCD_FRONT).
                Ảnh thứ hai là ảnh chân dung tự chụp (SELFIE) của người dùng.

                Yêu cầu bắt buộc:
                1. So sánh khuôn mặt chân dung trên CCCD (ảnh 1) với khuôn mặt trong ảnh Selfie (ảnh 2).
                2. Phát hiện dấu hiệu gian lận:
                   - Nếu CẢ 2 ảnh đều là ảnh thẻ CCCD/CMND (hoặc chụp lại ảnh thẻ thay vì người thật selfie), đặt "isBothImgIDCard": true và "isMatch": false.
                   - Nếu ảnh Selfie chụp lại qua màn hình điện thoại/máy tính, bị che khuất khuôn mặt hoặc quá mờ không thể đối chiếu, đặt "isMatch": false và giải thích rõ.
                3. Trả về DUY NHẤT 1 JSON object khớp chính xác schema sau (không kèm markdown hay văn bản thừa):
                {
                  "isMatch": true,
                  "similarity": 92.0,
                  "isBothImgIDCard": false,
                  "reason": "Giải thích ngắn gọn bằng tiếng Việt"
                }
                """;
    }

    private static double clampScore(double val) {
        if (!Double.isFinite(val)) return 0.0;
        return Math.max(0.0, Math.min(100.0, Math.round(val * 10.0) / 10.0));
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
