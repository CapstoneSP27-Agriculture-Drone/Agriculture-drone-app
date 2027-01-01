package com.droneapp.kyc;

import com.droneapp.module.iam.entity.AuditLog;
import com.droneapp.module.iam.entity.User;
import com.droneapp.module.iam.enums.Role;
import com.droneapp.module.iam.repository.AuditLogRepository;
import com.droneapp.module.iam.repository.UserRepository;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.enums.KycDocType;
import com.droneapp.module.kyc.service.GeminiKycService;
import com.droneapp.shared.config.GeminiProperties;
import com.droneapp.shared.exception.ApiException;
import com.droneapp.shared.storage.ObjectStorage;
import com.droneapp.shared.storage.StorageKeys;
import com.droneapp.shared.util.Actor;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class GeminiKycServiceTest {
    private static final Instant NOW = Instant.parse("2026-12-28T05:00:00Z");
    private HttpServer mockServer;
    private AtomicReference<String> lastApiKeyHeader;
    private AtomicReference<String> lastRequestBody;
    private AtomicReference<String> nextCandidateJson;

    private ObjectStorage storage;
    private UserRepository users;
    private AuditLogRepository auditLogs;
    private List<AuditLog> recordedAudits;
    private GeminiKycService service;

    @BeforeEach
    void setUp() throws IOException {
        lastApiKeyHeader = new AtomicReference<>();
        lastRequestBody = new AtomicReference<>();
        nextCandidateJson = new AtomicReference<>("{}");
        recordedAudits = new ArrayList<>();

        mockServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockServer.createContext("/v1beta/models/gemini-2.5-flash:generateContent", exchange -> {
            lastApiKeyHeader.set(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
            lastRequestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String geminiEnvelope = "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":"
                    + new ObjectMapper().writeValueAsString(nextCandidateJson.get())
                    + "}]}}]}";
            byte[] out = geminiEnvelope.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, out.length);
            exchange.getResponseBody().write(out);
            exchange.close();
        });
        mockServer.start();

        String baseUrl = "http://127.0.0.1:" + mockServer.getAddress().getPort() + "/v1beta";
        GeminiProperties props = new GeminiProperties("test-gemini-key", "gemini-2.5-flash", baseUrl, Duration.ofSeconds(5));

        storage = mock(ObjectStorage.class);
        users = mock(UserRepository.class);
        auditLogs = mock(AuditLogRepository.class);
        when(auditLogs.save(any())).thenAnswer(inv -> {
            AuditLog log = inv.getArgument(0);
            recordedAudits.add(log);
            return log;
        });

        service = new GeminiKycService(
                props,
                storage,
                users,
                auditLogs,
                new ObjectMapper(),
                Clock.fixed(NOW, ZoneOffset.UTC),
                HttpClient.newHttpClient()
        );
    }

    @AfterEach
    void tearDown() {
        if (mockServer != null) {
            mockServer.stop(0);
        }
    }

    @Test
    void extractDocumentDataSendsStructuredJsonRequestAndParsesAllFields() {
        nextCandidateJson.set("""
                {
                  "is_valid_format": true,
                  "validation_error": null,
                  "ocr_confidence": 96.4,
                  "document_number": "VN-UAV-2026-0089",
                  "full_name": "NGUYEN VAN A",
                  "issue_date": "2026-01-15",
                  "expiry_date": "2029-01-15",
                  "drone_model": "DJI Agras T50",
                  "tracking_device_id": "TRK-889922",
                  "permit_area_description": null
                }
                """);

        var result = service.extractDocumentData(
                "fake-jpeg-bytes".getBytes(StandardCharsets.UTF_8),
                "image/jpeg",
                KycDocType.DRONE_REG
        );

        assertThat(lastApiKeyHeader.get()).isEqualTo("test-gemini-key");
        assertThat(lastRequestBody.get()).contains("\"responseMimeType\":\"application/json\"");
        assertThat(lastRequestBody.get()).contains("\"responseSchema\"");
        assertThat(lastRequestBody.get()).contains("DRONE_REG");
        assertThat(result.isValidFormat()).isTrue();
        assertThat(result.ocrConfidence()).isEqualTo(96.4);
        assertThat(result.documentNumber()).isEqualTo("VN-UAV-2026-0089");
        assertThat(result.droneModel()).isEqualTo("DJI Agras T50");
        assertThat(result.trackingDeviceId()).isEqualTo("TRK-889922");

        // Kiểm tra CCCD mặt trước: chuẩn hóa ngày sinh DD/MM/YYYY -> YYYY-MM-DD, sửa O->0 và giữ dấu tiếng Việt
        nextCandidateJson.set("""
                {
                  "is_valid_format": true,
                  "validation_error": null,
                  "ocr_confidence": 97.0,
                  "document_number": "092O98001234",
                  "full_name": "  Họ và tên: nguyễn văn đức ",
                  "date_of_birth": "15/05/1995",
                  "issue_date": null,
                  "expiry_date": "15/05/2035",
                  "drone_model": null,
                  "tracking_device_id": null,
                  "permit_area_description": null
                }
                """);
        var cccd = service.extractDocumentData(
                "cccd-bytes".getBytes(StandardCharsets.UTF_8), "image/jpeg", KycDocType.CCCD_FRONT);
        assertThat(cccd.documentNumber()).isEqualTo("092098001234");
        assertThat(cccd.fullName()).isEqualTo("NGUYỄN VĂN ĐỨC");
        assertThat(cccd.dateOfBirth()).isEqualTo("1995-05-15");
        assertThat(cccd.expiryDate()).isEqualTo("2035-05-15");
    }

    @Test
    void compareFacesForcesNoMatchWhenBothImagesAreIdCardsAndBlocksForeignStorageKey() {
        nextCandidateJson.set("""
                {
                  "isMatch": true,
                  "similarity": 91.0,
                  "isBothImgIDCard": true,
                  "reason": "Cả hai ảnh đều là thẻ CCCD, không phải ảnh selfie người thật."
                }
                """);

        var fraudResult = service.compareFaces(
                "cccd-bytes".getBytes(StandardCharsets.UTF_8), "image/jpeg",
                "cccd-bytes-2".getBytes(StandardCharsets.UTF_8), "image/jpeg"
        );
        assertThat(fraudResult.isBothImgIDCard()).isTrue();
        assertThat(fraudResult.isMatch()).isFalse();
        assertThat(fraudResult.similarity()).isEqualTo(0.0);
        assertThat(fraudResult.reason()).contains("thẻ CCCD");

        // Kiểm tra bảo mật: user không thể chạy AI đọc ảnh private của user khác
        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        String foreignKey = StorageKeys.kycKey(userB, "image/jpeg");
        Throwable forbidden = catchThrowable(() -> service.extractDocumentFromStorage(
                new Actor(userA, Role.FARMER), foreignKey, KycDocType.CCCD_FRONT));
        assertThat(forbidden).isInstanceOf(ApiException.class);
        assertThat(((ApiException) forbidden).getStatus()).isEqualTo(HttpStatus.FORBIDDEN);

        // Kiểm tra verifySubmission ghi AuditLog cho luồng Human-in-the-loop
        User u = new User(userA, Role.FARMER, "Nguyễn A", "+84901234567", "a@test.vn", NOW);
        when(users.findById(userA)).thenReturn(Optional.of(u));
        String cccdKey = StorageKeys.kycKey(userA, "image/jpeg");
        String selfieKey = StorageKeys.kycKey(userA, "image/jpeg");
        when(storage.get(ObjectStorage.Visibility.PRIVATE, cccdKey))
                .thenReturn(Optional.of(new ObjectStorage.StoredObject("img1".getBytes(), "image/jpeg")));
        when(storage.get(ObjectStorage.Visibility.PRIVATE, selfieKey))
                .thenReturn(Optional.of(new ObjectStorage.StoredObject("img2".getBytes(), "image/jpeg")));

        var summary = service.verifySubmission(
                new Actor(userA, Role.FARMER),
                new KycAiDtos.VerifySubmissionRequest(cccdKey, selfieKey, List.of())
        );
        assertThat(summary.recommendation()).isEqualTo("RECOMMEND_REJECT");
        assertThat(summary.flags()).isNotEmpty();
        assertThat(recordedAudits).hasSize(1);
    }

    @Test
    void compareFacesApprovesSamePersonOn100ScaleWithNaturalCccdVariations() {
        nextCandidateJson.set("""
                {
                  "sameGenderAndAge": true,
                  "eyeScore": 86.0,
                  "noseScore": 89.0,
                  "mouthScore": 83.0,
                  "jawFaceShapeScore": 85.0,
                  "eyebrowScore": 76.0,
                  "majorDifferences": "Không có khác biệt lớn, chỉ khác ánh sáng và kiểu tóc",
                  "isBothImgIDCard": false,
                  "isMatch": true,
                  "similarity": 87.5,
                  "reason": "Cấu trúc xương hàm, mũi, mắt và tỷ lệ khuôn mặt trùng khớp."
                }
                """);

        var result = service.compareFaces(
                "cccd-bytes".getBytes(StandardCharsets.UTF_8), "image/jpeg",
                "selfie-bytes".getBytes(StandardCharsets.UTF_8), "image/jpeg"
        );

        assertThat(result.isMatch()).isTrue();
        assertThat(result.isBothImgIDCard()).isFalse();
        assertThat(result.similarity()).isEqualTo(87.5);
        assertThat(result.reason()).contains("trùng khớp");
        assertThat(lastRequestBody.get()).contains("jawFaceShapeScore");
        assertThat(lastRequestBody.get()).contains("isBothImgIDCard");
        assertThat(lastRequestBody.get()).doesNotContain("ẢNH 1B");
    }

    @Test
    void compareFacesNormalizesZeroToOneScaleSimilarity() {
        nextCandidateJson.set("""
                {
                  "sameGenderAndAge": true,
                  "eyeScore": 0.86,
                  "noseScore": 0.90,
                  "mouthScore": 0.84,
                  "jawFaceShapeScore": 0.87,
                  "eyebrowScore": 0.80,
                  "majorDifferences": null,
                  "isBothImgIDCard": false,
                  "isMatch": true,
                  "similarity": 0.88,
                  "reason": "Cùng một người."
                }
                """);

        var result = service.compareFaces(
                "cccd-bytes".getBytes(StandardCharsets.UTF_8), "image/jpeg",
                "selfie-bytes".getBytes(StandardCharsets.UTF_8), "image/jpeg"
        );

        assertThat(result.isMatch()).isTrue();
        assertThat(result.isBothImgIDCard()).isFalse();
        assertThat(result.similarity()).isEqualTo(88.0);
    }

    @Test
    void compareFacesRejectsDifferentPeopleAndContradictoryScores() {
        // 1. Hai người khác nhau rõ rệt
        nextCandidateJson.set("""
                {
                  "sameGenderAndAge": true,
                  "eyeScore": 45.0,
                  "noseScore": 35.0,
                  "mouthScore": 40.0,
                  "jawFaceShapeScore": 38.0,
                  "eyebrowScore": 42.0,
                  "majorDifferences": "Khác sống mũi và khung xương hàm",
                  "isBothImgIDCard": false,
                  "isMatch": false,
                  "similarity": 38.0,
                  "reason": "Hai người khác nhau rõ rệt."
                }
                """);
        var diff = service.compareFaces(
                "cccd".getBytes(StandardCharsets.UTF_8), "image/jpeg",
                "selfie".getBytes(StandardCharsets.UTF_8), "image/jpeg"
        );
        assertThat(diff.isMatch()).isFalse();
        assertThat(diff.similarity()).isEqualTo(38.0);

        // 2. AI kết luận mâu thuẫn: isMatch=true, similarity=86 nhưng noseScore quá thấp (42)
        nextCandidateJson.set("""
                {
                  "sameGenderAndAge": true,
                  "eyeScore": 84.0,
                  "noseScore": 42.0,
                  "mouthScore": 82.0,
                  "jawFaceShapeScore": 80.0,
                  "eyebrowScore": 81.0,
                  "majorDifferences": "Khác độ rộng cánh mũi",
                  "isBothImgIDCard": false,
                  "isMatch": true,
                  "similarity": 86.0,
                  "reason": "Có vẻ giống."
                }
                """);
        var contradictory = service.compareFaces(
                "cccd".getBytes(StandardCharsets.UTF_8), "image/jpeg",
                "selfie".getBytes(StandardCharsets.UTF_8), "image/jpeg"
        );
        assertThat(contradictory.isMatch()).isFalse();
        assertThat(contradictory.similarity()).isLessThanOrEqualTo(65.0);

        // 3. Khác giới tính / độ tuổi bất hợp lý
        nextCandidateJson.set("""
                {
                  "sameGenderAndAge": false,
                  "eyeScore": 85.0,
                  "noseScore": 85.0,
                  "mouthScore": 85.0,
                  "jawFaceShapeScore": 85.0,
                  "eyebrowScore": 85.0,
                  "majorDifferences": null,
                  "isBothImgIDCard": false,
                  "isMatch": true,
                  "similarity": 88.0,
                  "reason": "Không khớp giới tính."
                }
                """);
        var wrongBio = service.compareFaces(
                "cccd".getBytes(StandardCharsets.UTF_8), "image/jpeg",
                "selfie".getBytes(StandardCharsets.UTF_8), "image/jpeg"
        );
        assertThat(wrongBio.isMatch()).isFalse();
        assertThat(wrongBio.similarity()).isLessThanOrEqualTo(50.0);
    }
}
