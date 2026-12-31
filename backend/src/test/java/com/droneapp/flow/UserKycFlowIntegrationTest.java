package com.droneapp.flow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Luồng 1: User JWT auto-provisioning -> Profile update -> Upload & KYC CCCD -> Admin KYC review.
 */
@SuppressWarnings("null")
class UserKycFlowIntegrationTest extends FlowTestSupport {
    @Autowired
    private ObjectMapper json;

    private String uploadKycBase64(String bearer) throws Exception {
        String res = mvc.perform(post("/api/v1/uploads/kyc")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"base64\":\"" + SAMPLE_JPEG_BASE64 + "\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("storageKey").asText();
    }

    @Test
    @DisplayName("TC-101: First GET /users/me auto-provisions FARMER user with UNSUBMITTED KYC")
    void tc101_autoProvisionsFarmerOnFirstMeCall() throws Exception {
        UUID userId = UUID.randomUUID();
        String bearer = bearerFor(userId, "nongdan1@gmail.com", null);

        mvc.perform(get("/api/v1/users/me").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(userId.toString()))
                .andExpect(jsonPath("$.email").value("nongdan1@gmail.com"))
                .andExpect(jsonPath("$.role").value("FARMER"))
                .andExpect(jsonPath("$.kycStatus").value("UNSUBMITTED"));

        assertThat(store.users).containsKey(userId);
    }

    @Test
    @DisplayName("TC-102: PATCH /users/me updates fullName, province, and addressText")
    void tc102_updatesProfileSuccessfully() throws Exception {
        UUID userId = UUID.randomUUID();
        String bearer = bearerFor(userId, "nongdan2@gmail.com", null);

        mvc.perform(patch("/api/v1/users/me")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Nguyễn Văn An",
                                  "email": "nongdan2@gmail.com",
                                  "province": "Cần Thơ",
                                  "addressText": "Ô Môn, Cần Thơ"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Nguyễn Văn An"))
                .andExpect(jsonPath("$.province").value("Cần Thơ"))
                .andExpect(jsonPath("$.addressText").value("Ô Môn, Cần Thơ"));

        assertThat(store.users.get(userId).getFullName()).isEqualTo("Nguyễn Văn An");
    }

    @Test
    @DisplayName("TC-103: Upload 3 KYC photos (multipart & base64), get signed URL, submit KYC -> PENDING")
    void tc103_uploadKycSignedUrlAndSubmitKyc() throws Exception {
        UUID userId = UUID.randomUUID();
        String bearer = bearerFor(userId, "kyc1@gmail.com", null);

        // Multipart upload for front CCCD
        MockMultipartFile file = new MockMultipartFile("file", "front.jpg", "image/jpeg", SAMPLE_JPEG);
        String frontRes = mvc.perform(multipart("/api/v1/uploads/kyc")
                        .file(file)
                        .header("Authorization", bearer))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.storageKey").isString())
                .andReturn().getResponse().getContentAsString();
        String frontKey = json.readTree(frontRes).get("storageKey").asText();

        // Base64 uploads for back CCCD and selfie
        String backKey = uploadKycBase64(bearer);
        String selfieKey = uploadKycBase64(bearer);

        // Owner fetches signed URL for front photo
        mvc.perform(get("/api/v1/uploads/kyc/signed-url")
                        .param("key", frontKey)
                        .header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.containsString("/storage/v1/object/sign/agridrone-kyc/")));

        // Submit KYC
        mvc.perform(put("/api/v1/users/me/kyc")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Nguyễn Văn KYC",
                                  "idNumber": "092098001234", "phone": "0998001234",
                                  "idFrontKey": "%s",
                                  "idBackKey": "%s",
                                  "selfieKey": "%s"
                                }
                                """.formatted(frontKey, backKey, selfieKey)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kycStatus").value("PENDING"))
                .andExpect(jsonPath("$.kycIdNumber").value("092098001234"));
    }

    @Test
    @DisplayName("TC-104: Admin lists PENDING KYC and approves -> APPROVED + AuditLog recorded")
    void tc104_adminListsAndApprovesKyc() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        String userBearer = bearerFor(userId, "kyc2@gmail.com", null);
        String adminBearer = adminBearer(adminId);

        String k1 = uploadKycBase64(userBearer);
        String k2 = uploadKycBase64(userBearer);
        String k3 = uploadKycBase64(userBearer);
        mvc.perform(put("/api/v1/users/me/kyc")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Trần Minh","idNumber":"092098001235", "phone": "0998001235","idFrontKey":"%s","idBackKey":"%s","selfieKey":"%s"}
                                """.formatted(k1, k2, k3)))
                .andExpect(status().isOk());

        mvc.perform(get("/api/v1/admin/kyc")
                        .param("status", "PENDING")
                        .header("Authorization", adminBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value(userId.toString()));

        mvc.perform(post("/api/v1/admin/users/" + userId + "/kyc-review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\",\"reason\":\"Hợp lệ\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kycStatus").value("APPROVED"));

        assertThat(store.auditLogs).hasSize(1);
        assertThat(store.auditLogs.get(0).getAction()).isEqualTo("USER_KYC_APPROVED");
    }

    @Test
    @DisplayName("TC-105: Admin rejects KYC with reason -> REJECTED, user resubmits -> PENDING")
    void tc105_adminRejectsKycAndUserResubmits() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID adminId = UUID.randomUUID();
        String userBearer = bearerFor(userId, "kyc3@gmail.com", null);
        String adminBearer = adminBearer(adminId);

        String k1 = uploadKycBase64(userBearer);
        String k2 = uploadKycBase64(userBearer);
        String k3 = uploadKycBase64(userBearer);
        String payload = """
                {"fullName":"Lê Thị C","idNumber":"092098001236", "phone": "0998001236","idFrontKey":"%s","idBackKey":"%s","selfieKey":"%s"}
                """.formatted(k1, k2, k3);

        mvc.perform(put("/api/v1/users/me/kyc").header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk());

        mvc.perform(post("/api/v1/admin/users/" + userId + "/kyc-review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"REJECTED\",\"reason\":\"Ảnh mờ góc phải\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kycStatus").value("REJECTED"))
                .andExpect(jsonPath("$.kycNote").value("Ảnh mờ góc phải"));

        // User resubmits
        mvc.perform(put("/api/v1/users/me/kyc").header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kycStatus").value("PENDING"));
    }

    @Test
    @DisplayName("TC-106: PATCH /users/me with blank fullName returns 400 VALIDATION_ERROR with fieldErrors object")
    void tc106_blankFullNameReturns400ValidationError() throws Exception {
        String bearer = bearerFor(UUID.randomUUID(), "val1@gmail.com", null);

        mvc.perform(patch("/api/v1/users/me")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.fullName").isString());
    }

    @Test
    @DisplayName("TC-107: Uploading non-image bytes or empty file to /uploads/kyc returns 400")
    void tc107_invalidOrEmptyFileRejected() throws Exception {
        String bearer = bearerFor(UUID.randomUUID(), "file1@gmail.com", null);

        String fakeHtmlBase64 = java.util.Base64.getEncoder()
                .encodeToString("<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8));
        mvc.perform(post("/api/v1/uploads/kyc")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"base64\":\"" + fakeHtmlBase64 + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("UNSUPPORTED_FILE"));

        mvc.perform(post("/api/v1/uploads/kyc")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"base64\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("EMPTY_FILE"));
    }

    @Test
    @DisplayName("TC-108: Duplicate CCCD returns 409 and foreign storageKey returns 400")
    void tc108_duplicateIdNumberAndForeignStorageKeyRejected() throws Exception {
        String bearerA = bearerFor(UUID.randomUUID(), "userA@gmail.com", null);
        String bearerB = bearerFor(UUID.randomUUID(), "userB@gmail.com", null);

        String a1 = uploadKycBase64(bearerA);
        String a2 = uploadKycBase64(bearerA);
        String a3 = uploadKycBase64(bearerA);
        mvc.perform(put("/api/v1/users/me/kyc").header("Authorization", bearerA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"User A","idNumber":"092099999999", "phone": "0999999999","idFrontKey":"%s","idBackKey":"%s","selfieKey":"%s"}
                                """.formatted(a1, a2, a3)))
                .andExpect(status().isOk());

        // User B tries duplicate idNumber
        String b1 = uploadKycBase64(bearerB);
        String b2 = uploadKycBase64(bearerB);
        String b3 = uploadKycBase64(bearerB);
        mvc.perform(put("/api/v1/users/me/kyc").header("Authorization", bearerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"User B","idNumber":"092099999999", "phone": "0999999999","idFrontKey":"%s","idBackKey":"%s","selfieKey":"%s"}
                                """.formatted(b1, b2, b3)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_ID_NUMBER"));

        // User B tries using User A's storageKey
        mvc.perform(put("/api/v1/users/me/kyc").header("Authorization", bearerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"User B","idNumber":"092088888888", "phone": "0988888888","idFrontKey":"%s","idBackKey":"%s","selfieKey":"%s"}
                                """.formatted(a1, b2, b3)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_KYC_DOCUMENT"));
    }

    @Test
    @DisplayName("TC-109: Unauthenticated GET /users/me and GET /uploads/kyc/signed-url must return 401")
    void tc109_unauthenticatedRequestsReturn401() throws Exception {
        mvc.perform(get("/api/v1/users/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mvc.perform(get("/api/v1/uploads/kyc/signed-url").param("key", "kyc/" + UUID.randomUUID() + "/" + UUID.randomUUID() + ".jpg"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("TC-110: FARMER role calling admin KYC endpoints must return 403 FORBIDDEN")
    void tc110_farmerCannotAccessAdminKycEndpoints() throws Exception {
        UUID farmerId = UUID.randomUUID();
        String farmerBearer = bearerFor(farmerId, "farmer-sec@gmail.com", null);

        mvc.perform(get("/api/v1/admin/kyc").header("Authorization", farmerBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        mvc.perform(post("/api/v1/admin/users/" + farmerId + "/kyc-review")
                        .header("Authorization", farmerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("TC-111: User B cannot request signed URL for User A's private KYC key (403)")
    void tc111_userBCannotReadUserAKycSignedUrl() throws Exception {
        String bearerA = bearerFor(UUID.randomUUID(), "ownerA@gmail.com", null);
        String bearerB = bearerFor(UUID.randomUUID(), "otherB@gmail.com", null);
        String keyA = uploadKycBase64(bearerA);

        mvc.perform(get("/api/v1/uploads/kyc/signed-url")
                        .param("key", keyA)
                        .header("Authorization", bearerB))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN_KYC_DOCUMENT"));
    }

    @Test
    @DisplayName("TC-112: Response shapes match Mobile contract (raw DTO, no {data} wrapper, ApiError fields)")
    void tc112_matchesMobileContractShapes() throws Exception {
        UUID userId = UUID.randomUUID();
        String bearer = bearerFor(userId, "contract1@gmail.com", null);

        String meBody = mvc.perform(get("/api/v1/users/me").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode meNode = json.readTree(meBody);
        assertThat(meNode.has("data")).isFalse();
        assertThat(meNode.has("id")).isTrue();
        assertThat(meNode.has("fullName")).isTrue();
        assertThat(meNode.has("role")).isTrue();
        assertThat(meNode.has("kycStatus")).isTrue();
        assertThat(meNode.has("avatarUrl")).isTrue();
        assertThat(meNode.has("kycFrontKey")).isTrue();

        String pubUpload = mvc.perform(post("/api/v1/uploads")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"base64\":\"" + SAMPLE_JPEG_BASE64 + "\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(pubUpload).get("url").asText()).startsWith("https://");
    }
}
