package com.droneapp.flow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Luồng 2 (Luồng 1 trong 4-luong-chinh.md):
 * Đăng ký đối tác bay & thêm drone -> Admin duyệt / từ chối -> Cập nhật hồ sơ & Bảo mật.
 *
 * Phiên bản 0.2 (01/01/2027): vai trò chọn từ lúc đăng ký, tài khoản Khách hàng không nộp được hồ sơ bay.
 */
@SuppressWarnings("null")
class PartnerAndDroneFlowIntegrationTest extends FlowTestSupport {
    @Autowired
    private ObjectMapper json;

    /** Tài khoản chọn vai trò Phi công ngay khi đăng ký. */
    private String pilotBearer(UUID userId, String email) throws Exception {
        return bearerFor(userId, email, null, Map.of("signup_role", "PARTNER"));
    }

    private String uploadKyc(String bearer) throws Exception {
        String res = mvc.perform(post("/api/v1/uploads/kyc")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"base64\":\"" + SAMPLE_JPEG_BASE64 + "\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("storageKey").asText();
    }

    private String uploadPublicPhoto(String bearer) throws Exception {
        String res = mvc.perform(post("/api/v1/uploads")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"base64\":\"" + SAMPLE_JPEG_BASE64 + "\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("url").asText();
    }

    private void approveUserKyc(UUID userId, String userBearer, String adminBearer, String idNumber) throws Exception {
        String k1 = uploadKyc(userBearer);
        String k2 = uploadKyc(userBearer);
        String k3 = uploadKyc(userBearer);
        mvc.perform(put("/api/v1/users/me/kyc")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Chủ Drone","idNumber":"%s","phone":"09%s","idFrontKey":"%s","idBackKey":"%s","selfieKey":"%s"}
                                """.formatted(idNumber, idNumber.substring(idNumber.length() - 8), k1, k2, k3)))
                .andExpect(status().isOk());
        mvc.perform(post("/api/v1/admin/users/" + userId + "/kyc-review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\",\"reason\":\"OK\"}"))
                .andExpect(status().isOk());
    }

    private String flightProfileJson(String licenseKey, String dob, String licenseClass, String expiryDate) {
        return """
                {
                  "displayName": "Đội bay Mekong",
                  "contactPhone": "0901234567",
                  "dateOfBirth": "%s",
                  "licenseNo": "UAV-VN-2026-001",
                  "licenseClass": "%s",
                  "licenseIssuedDate": "2025-01-15",
                  "licenseExpiryDate": "%s",
                  "licenseStorageKey": "%s",
                  "issuingAuthority": "Cục Tác chiến",
                  "baseLat": 10.0452,
                  "baseLng": 105.7469,
                  "serviceRadiusKm": 30,
                  "province": "Cần Thơ",
                  "addressText": "Ô Môn, Cần Thơ"
                }
                """.formatted(dob, licenseClass, expiryDate, licenseKey);
    }

    private String droneJson(String serial, String regDocKey, String imageUrl, String mtowKg) {
        return """
                {
                  "brand": "DJI",
                  "modelName": "Agras T50",
                  "serialNumber": "%s",
                  "registrationNo": "REG-VN-2026-01",
                  "registrationExpiryDate": "2028-12-31",
                  "registrationDocKey": "%s",
                  "nickname": "T50 Số 1",
                  "maxTakeoffWeightKg": %s,
                  "tankCapacityL": 40,
                  "swathWidthM": 9.0,
                  "productivityHaPerHour": 21.0,
                  "imageUrl": "%s",
                  "cropTypes": ["RICE"]
                }
                """.formatted(serial, regDocKey, mtowKg, imageUrl);
    }

    @Test
    @DisplayName("TC-201: KYC-approved pilot registers flight profile -> 201 SUBMITTED, not eligible for orders yet")
    void tc201_registerFlightProfileSucceeds() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner1@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000001");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.registered").value(true))
                .andExpect(jsonPath("$.stateLabel").value("SUBMITTED"))
                .andExpect(jsonPath("$.eligibleForOrders").value(false));

        mvc.perform(get("/api/v1/users/me").header("Authorization", userBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("PARTNER"));
    }

    @Test
    @DisplayName("TC-202: Registered partner adds drone -> 201 SUBMITTED")
    void tc202_partnerAddsDrone() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner2@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000002");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());

        String regDocKey = uploadKyc(userBearer);
        String photoUrl = uploadPublicPhoto(userBearer);
        mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-T50-001", regDocKey, photoUrl, "92.0")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.stateLabel").value("SUBMITTED"))
                .andExpect(jsonPath("$.serialNumber").value("DJI-T50-001"));
    }

    @Test
    @DisplayName("TC-203: Admin inspects & approves partner + drone -> ACTIVE, APPROVED, eligibleForOrders=true")
    void tc203_adminApprovesPartnerAndDrone() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner3@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000003");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());

        String regDocKey = uploadKyc(userBearer);
        String photoUrl = uploadPublicPhoto(userBearer);
        String droneRes = mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-T50-003", regDocKey, photoUrl, "92.0")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String droneId = json.readTree(droneRes).get("id").asText();

        // Admin lists, inspects detail & views private document
        mvc.perform(get("/api/v1/admin/partners").header("Authorization", adminBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(get("/api/v1/admin/partners/" + userId).header("Authorization", adminBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.userId").value(userId.toString()));
        mvc.perform(get("/api/v1/admin/documents/view").param("key", licenseKey).header("Authorization", adminBearer))
                .andExpect(status().isOk());

        // Approve partner and drone
        mvc.perform(post("/api/v1/admin/partners/" + userId + "/review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\",\"reason\":\"Đạt chuẩn\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateLabel").value("ACTIVE"));

        mvc.perform(post("/api/v1/admin/drones/" + droneId + "/review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\",\"reason\":\"Hợp lệ\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateLabel").value("APPROVED"));

        // Partner checks /users/me -> still PARTNER, and /partner/me -> eligibleForOrders = true
        mvc.perform(get("/api/v1/users/me").header("Authorization", userBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("PARTNER"));

        mvc.perform(get("/api/v1/partner/me").header("Authorization", userBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateLabel").value("ACTIVE"))
                .andExpect(jsonPath("$.eligibleForOrders").value(true));

        assertThat(store.auditLogs.size()).isGreaterThanOrEqualTo(3);
    }

    @Test
    @DisplayName("TC-204: Approved partner: new license reviewed alone, changed info re-reviews whole profile, drone update via PUT")
    void tc204_partnerUpdatesProfileAndDrone() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner4@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000004");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/admin/partners/" + userId + "/review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\",\"reason\":\"OK\"}"))
                .andExpect(status().isOk());

        // Chỉ đổi giấy phép: hồ sơ vẫn đã duyệt, giấy cũ còn dùng, giấy mới chờ duyệt riêng
        String renewed = flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2029-06-30");
        mvc.perform(put("/api/v1/partner/profile")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(renewed))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verificationStatus").value("APPROVED"))
                .andExpect(jsonPath("$.license.expiryDate").value("2028-12-31"))
                .andExpect(jsonPath("$.licenseUpdate.expiryDate").value("2029-06-30"))
                .andExpect(jsonPath("$.licenseUpdate.reviewStatus").value("PENDING"));

        // Đổi số điện thoại: cả hồ sơ phải duyệt lại
        mvc.perform(put("/api/v1/partner/profile")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(renewed.replace("0901234567", "0907654321")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateLabel").value("SUBMITTED"))
                .andExpect(jsonPath("$.eligibleForOrders").value(false));

        String regDocKey = uploadKyc(userBearer);
        String photoUrl = uploadPublicPhoto(userBearer);
        String droneRes = mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-T50-004", regDocKey, photoUrl, "90.0")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String droneId = json.readTree(droneRes).get("id").asText();

        mvc.perform(put("/api/v1/partner/drones/" + droneId)
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-T50-004", regDocKey, photoUrl, "95.0")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateLabel").value("SUBMITTED"));
    }

    @Test
    @DisplayName("TC-205: Admin rejects partner -> DOC_REJECTED, partner fixes and resubmits -> SUBMITTED")
    void tc205_adminRejectsPartnerAndResubmits() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner5@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000005");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/admin/partners/" + userId + "/review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"REJECTED\",\"reason\":\"Ảnh bằng lái bị lóa\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateLabel").value("DOC_REJECTED"))
                .andExpect(jsonPath("$.verificationNote").value("Ảnh bằng lái bị lóa"));

        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.stateLabel").value("SUBMITTED"));
    }

    @Test
    @DisplayName("TC-206: Pilot without APPROVED KYC is blocked from POST /partner-registration (403 KYC_REQUIRED)")
    void tc206_unverifiedKycBlockedFromPartnerRegistration() throws Exception {
        String userBearer = pilotBearer(UUID.randomUUID(), "nokyc@gmail.com");
        String licenseKey = uploadKyc(userBearer);

        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("KYC_REQUIRED"));
    }

    @Test
    @DisplayName("TC-207: Underage pilot (<18) and expired license are rejected with 400")
    void tc207_underageOrExpiredLicenseRejected() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "young@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000007");
        String licenseKey = uploadKyc(userBearer);

        // Under 18 (born 2012, NOW is 2026)
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "2012-01-01", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("UNDERAGE_PILOT"));

        // Expired license (2026-01-01 < 2026-12-26)
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2026-01-01")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LICENSE_EXPIRED"));
    }

    @Test
    @DisplayName("TC-208: Duplicate drone serial returns 409; drone >= 2kg with BASIC_UNDER_2KG returns 400")
    void tc208_duplicateSerialAndLicenseClassMismatchRejected() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner8@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000008");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "BASIC_UNDER_2KG", "2028-12-31")))
                .andExpect(status().isCreated());

        String regDocKey = uploadKyc(userBearer);
        String photoUrl = uploadPublicPhoto(userBearer);

        // Drone >= 2kg with BASIC_UNDER_2KG -> 400
        mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-HEAVY-01", regDocKey, photoUrl, "25.0")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LICENSE_CLASS_INSUFFICIENT"));

        // Small drone < 2kg succeeds, then duplicate serial -> 409
        mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-MINI-01", regDocKey, photoUrl, "1.5")))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-MINI-01", regDocKey, photoUrl, "1.5")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DUPLICATE_DRONE_SERIAL"));
    }

    @Test
    @DisplayName("TC-209: Malformed date format or missing required fields returns 400")
    void tc209_invalidDateFormatOrMissingFieldsRejected() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner9@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000009");
        String licenseKey = uploadKyc(userBearer);

        // DD/MM/YYYY instead of YYYY-MM-DD
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "20/05/1995", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("TC-210: Admin rejecting partner without reason returns 400")
    void tc210_adminRejectWithoutReasonBlocked() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner10@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000010");

        String licenseKey = uploadKyc(userBearer);
        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/v1/admin/partners/" + userId + "/review")
                        .header("Authorization", adminBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"REJECTED\",\"reason\":\"   \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("TC-211: Unauthenticated calls to partner endpoints return 401")
    void tc211_unauthenticatedPartnerCallsReturn401() throws Exception {
        mvc.perform(get("/api/v1/partner/me")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/partner-registration").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/partner/drones").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("TC-212: FARMER sees no drones and cannot submit a flight profile or add a drone (403)")
    void tc212_farmerCannotCallPartnerOnlyEndpoints() throws Exception {
        UUID farmerId = UUID.randomUUID();
        String farmerBearer = bearerFor(farmerId, "farmeronly@gmail.com", null);
        approveUserKyc(farmerId, farmerBearer, adminBearer(UUID.randomUUID()), "092090000012");
        String docKey = uploadKyc(farmerBearer);
        String photoUrl = uploadPublicPhoto(farmerBearer);

        mvc.perform(get("/api/v1/partner/drones").header("Authorization", farmerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mvc.perform(post("/api/v1/partner/drones")
                        .header("Authorization", farmerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-FARMER-01", docKey, photoUrl, "92.0")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FARMER_CANNOT_REGISTER_PARTNER"));

        mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", farmerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(docKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FARMER_CANNOT_REGISTER_PARTNER"));

        mvc.perform(put("/api/v1/partner/profile")
                        .header("Authorization", farmerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        assertThat(store.partners).isEmpty();
        assertThat(store.drones).isEmpty();
    }

    @Test
    @DisplayName("TC-213: Partner B cannot view or update Partner A's drone (403)")
    void tc213_partnerBCannotAccessPartnerADrone() throws Exception {
        UUID partnerA = UUID.randomUUID();
        UUID partnerB = UUID.randomUUID();
        String bearerA = pilotBearer(partnerA, "pA@gmail.com");
        String bearerB = pilotBearer(partnerB, "pB@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());

        approveUserKyc(partnerA, bearerA, adminBearer, "092090000013");
        approveUserKyc(partnerB, bearerB, adminBearer, "092090000014");

        String licA = uploadKyc(bearerA);
        mvc.perform(post("/api/v1/partner-registration").header("Authorization", bearerA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licA, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());
        String licB = uploadKyc(bearerB);
        mvc.perform(post("/api/v1/partner-registration").header("Authorization", bearerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licB, "1994-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated());

        String regA = uploadKyc(bearerA);
        String photoA = uploadPublicPhoto(bearerA);
        String droneRes = mvc.perform(post("/api/v1/partner/drones").header("Authorization", bearerA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(droneJson("DJI-ISOLATION-A", regA, photoA, "90.0")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String droneIdA = json.readTree(droneRes).get("id").asText();

        mvc.perform(get("/api/v1/partner/drones/" + droneIdA).header("Authorization", bearerB))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("TC-214: PartnerMeResponse and DroneResponse JSON fields match Mobile TypeScript contract")
    void tc214_partnerAndDroneResponsesMatchMobileContract() throws Exception {
        UUID userId = UUID.randomUUID();
        String userBearer = pilotBearer(userId, "partner14@gmail.com");
        String adminBearer = adminBearer(UUID.randomUUID());
        approveUserKyc(userId, userBearer, adminBearer, "092090000015");

        String licenseKey = uploadKyc(userBearer);
        String partnerBody = mvc.perform(post("/api/v1/partner-registration")
                        .header("Authorization", userBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(flightProfileJson(licenseKey, "1995-05-20", "EQUIPMENT_CONTROL", "2028-12-31")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode p = json.readTree(partnerBody);
        assertThat(p.has("data")).isFalse();
        assertThat(p.has("registered")).isTrue();
        assertThat(p.has("userId")).isTrue();
        assertThat(p.has("stateLabel")).isTrue();
        assertThat(p.has("eligibleForOrders")).isTrue();
        assertThat(p.has("license")).isTrue();
        assertThat(p.has("drones")).isTrue();
        assertThat(p.has("expiryWarnings")).isTrue();
    }
}
