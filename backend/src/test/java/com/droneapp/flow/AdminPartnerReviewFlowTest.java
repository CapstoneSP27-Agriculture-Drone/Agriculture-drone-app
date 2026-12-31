package com.droneapp.flow;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Partner profile and drone review over HTTP against a throwaway PostGIS container. */
class AdminPartnerReviewFlowTest extends AdminFlowTestBase {
    private static final String BASE = "/api/v1/admin/partner-submissions";
    private static final Instant T0 = Instant.parse("2026-12-20T00:00:00Z");
    private static final String APPROVE = "{\"decision\":\"APPROVED\",\"version\":0}";

    private UUID admin;
    private UUID older;
    private UUID newer;
    private UUID approved;
    private UUID newDrone;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        admin = user("ADMIN", "admin@x.vn", "APPROVED");
        newer = partner("Đội bay Mới", "0911000222", "moi@x.vn", "PENDING", "GP-222", 20);
        older = partner("Đội bay Cũ", "0901 234 567", "cu@x.vn", "PENDING", "GP-111", 10);
        approved = partner("Đã duyệt", "+84933000444", "dd@x.vn", "APPROVED", "GP-333", 30);
        partner("Đã duyệt không chờ", "0944000555", "kc@x.vn", "APPROVED", "GP-444", 40);
        UUID rejected = partner("Bị từ chối", "0955000666", "tc@x.vn", "REJECTED", "GP-555", 5);
        drone(approved, "S1", "APPROVED");
        newDrone = drone(approved, "S2", "PENDING");
        drone(rejected, "S3", "PENDING");
    }

    @Test
    void queueHasPendingProfilesAndApprovedPartnersWithPendingDrones() throws Exception {
        list("").andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].displayName", contains("Đội bay Cũ", "Đội bay Mới", "Đã duyệt")))
                .andExpect(jsonPath("$.items[*].droneCount", contains(0, 0, 2)))
                .andExpect(jsonPath("$.items[*].pendingDroneCount", contains(0, 0, 1)));
        list("?size=1&page=1").andExpect(jsonPath("$.items[*].displayName", contains("Đội bay Mới")))
                .andExpect(jsonPath("$.totalElements").value(3));
        list("?status=REJECTED").andExpect(jsonPath("$.items[*].displayName", contains("Bị từ chối")));
        list("?status=APPROVED").andExpect(jsonPath("$.totalElements").value(2));
    }

    @Test
    void searchesByPhoneNameEmailAndLicenseNumber() throws Exception {
        for (String term : new String[]{"0901234567", "+84901234567", "ĐỘI BAY CŨ", "cu@x", "gp-111"}) {
            search(term).andExpect(status().isOk())
                    .andExpect(jsonPath("$.items[*].displayName", contains("Đội bay Cũ")));
        }
        search("0933000444").andExpect(jsonPath("$.items[*].displayName", contains("Đã duyệt")));
        search("%").andExpect(jsonPath("$.items", empty()));
    }

    @Test
    void approvesProfileWithLicenseOnce() throws Exception {
        mvc.perform(get(BASE + "/" + older).with(as(admin, "ADMIN"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.license.storageKey").value("license"))
                .andExpect(jsonPath("$.kycStatus").value("APPROVED"))
                .andExpect(jsonPath("$.version").value(0));

        review(older.toString(), APPROVE).andExpect(status().isOk())
                .andExpect(jsonPath("$.verificationStatus").value("APPROVED"))
                .andExpect(jsonPath("$.license.reviewStatus").value("APPROVED"))
                .andExpect(jsonPath("$.version").value(1));
        assertThat(count("audit_logs WHERE action = 'PARTNER_APPROVED'")).isEqualTo(1);
        assertThat(count("notifications WHERE type = 'PARTNER_APPROVED'")).isEqualTo(1);

        review(older.toString(), "{\"decision\":\"APPROVED\",\"version\":1}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SUBMISSION_ALREADY_REVIEWED"));
    }

    @Test
    void profileRejectionNeedsAReasonAndApprovalNeedsKyc() throws Exception {
        review(older.toString(), "{\"decision\":\"REJECTED\",\"version\":0}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REJECTION_REASON_REQUIRED"));

        jdbc.update("UPDATE app_users SET kyc_status = 'PENDING' WHERE id = ?", older);
        review(older.toString(), APPROVE).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("KYC_NOT_APPROVED"));
        assertThat(count("audit_logs")).isZero();

        review(older.toString(), "{\"decision\":\"REJECTED\",\"reason\":\"Giấy phép mờ\",\"version\":0}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verificationStatus").value("REJECTED"))
                .andExpect(jsonPath("$.reviewNote").value("Giấy phép mờ"));
    }

    @Test
    void refusesChangedOrUnknownSubmissions() throws Exception {
        jdbc.update("UPDATE partner_profiles SET version = version + 1 WHERE user_id = ?", older);
        review(older.toString(), APPROVE).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SUBMISSION_CHANGED"));
        review(UUID.randomUUID().toString(), APPROVE).andExpect(status().isNotFound());
        review(older + "/drones/" + newDrone, APPROVE).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("DRONE_NOT_FOUND"));
        assertThat(count("audit_logs")).isZero();
    }

    @Test
    void reviewingTheLastPendingDroneClearsTheQueueEntry() throws Exception {
        String path = approved + "/drones/" + newDrone;
        review(path, "{\"decision\":\"REJECTED\",\"version\":0}").andExpect(status().isBadRequest());
        review(path, APPROVE).andExpect(status().isOk())
                .andExpect(jsonPath("$.drones[?(@.info.serialNumber == 'S2')].info.reviewStatus", contains("APPROVED")))
                .andExpect(jsonPath("$.drones[?(@.info.serialNumber == 'S2')].version", contains(1)));
        review(path, "{\"decision\":\"APPROVED\",\"version\":1}").andExpect(status().isConflict());
        assertThat(count("audit_logs WHERE action = 'DRONE_APPROVED'")).isEqualTo(1);
        list("").andExpect(jsonPath("$.items[*].displayName", contains("Đội bay Cũ", "Đội bay Mới")));
    }

    /** Phiên bản 0.1 (31/12/2026): gia hạn giữ nguyên số giấy phép, giấy mới nằm cạnh giấy cũ đến khi được duyệt (V12). */
    @Test
    void renewedLicenseWithTheSameNumberIsReviewedAloneAndReplacesTheOldOne() throws Exception {
        UUID renewal = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO partner_documents (id, partner_id, pilot_user_id, document_type, document_no, license_class,
                                               expiry_date, storage_key, created_at)
                VALUES (?, ?, ?, 'UAV_PILOT_LICENSE', 'GP-333', 'EQUIPMENT_CONTROL', ?, 'renewal', now() + interval '1 minute')
                """, renewal, approved, approved, LocalDate.now().plusYears(3));
        jdbc.update("UPDATE drones SET review_status = 'APPROVED'");

        list("").andExpect(jsonPath("$.items[*].displayName", contains("Đội bay Cũ", "Đội bay Mới", "Đã duyệt")))
                .andExpect(jsonPath("$.items[2].hasPendingPaper").value(true));
        mvc.perform(get(BASE + "/" + approved).with(as(admin, "ADMIN"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.license.storageKey").value("license"))
                .andExpect(jsonPath("$.licenseUpdate.storageKey").value("renewal"));

        String path = approved + "/documents/" + renewal;
        review(path, "{\"decision\":\"APPROVED\",\"version\":7}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SUBMISSION_CHANGED"));
        review(path, APPROVE).andExpect(status().isOk())
                .andExpect(jsonPath("$.verificationStatus").value("APPROVED"))
                .andExpect(jsonPath("$.license.storageKey").value("renewal"))
                .andExpect(jsonPath("$.licenseUpdate").doesNotExist());
        assertThat(count("partner_documents WHERE document_no = 'GP-333' AND deleted_at IS NOT NULL")).isEqualTo(1);
        assertThat(count("audit_logs WHERE action = 'PARTNER_LICENSE_APPROVED'")).isEqualTo(1);
        review(older + "/documents/" + renewal, APPROVE).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROFILE_REVIEW_REQUIRED"));
    }

    @Test
    void onlyAdminsHaveAccess() throws Exception {
        mvc.perform(get(BASE)).andExpect(status().isUnauthorized());
        mvc.perform(get(BASE).with(as(newer, "PARTNER"))).andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/" + newer + "/review").with(as(newer, "PARTNER"))
                .contentType(MediaType.APPLICATION_JSON).content(APPROVE)).andExpect(status().isForbidden());
    }

    private ResultActions list(String query) throws Exception {
        return mvc.perform(get(BASE + query).with(as(admin, "ADMIN")));
    }

    private ResultActions search(String term) throws Exception {
        return mvc.perform(get(BASE).param("search", term).with(as(admin, "ADMIN")));
    }

    private ResultActions review(String path, String body) throws Exception {
        return mvc.perform(post(BASE + "/" + path + "/review").with(as(admin, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private UUID user(String role, String email, String kyc) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, email, kyc_status) VALUES (?, ?, ?, ?, ?)",
                id, role, email, email, kyc);
        return id;
    }

    private UUID partner(String name, String phone, String email, String verification, String licenseNo, int minutes) {
        UUID id = user("PARTNER", email, "APPROVED");
        jdbc.update("""
                INSERT INTO partner_profiles (user_id, partner_type, display_name, contact_phone, base_lat, base_lng,
                                              verification_status, updated_at)
                VALUES (?, 'INDIVIDUAL', ?, ?, 10.0, 106.0, ?, ?)
                """, id, name, phone, verification, Timestamp.from(T0.plusSeconds(minutes * 60L)));
        jdbc.update("""
                INSERT INTO partner_documents (partner_id, pilot_user_id, document_type, document_no, license_class, expiry_date,
                                               storage_key, review_status)
                VALUES (?, ?, 'UAV_PILOT_LICENSE', ?, 'EQUIPMENT_CONTROL', ?, 'license', ?)
                """, id, id, licenseNo, LocalDate.now().plusYears(1), verification);
        return id;
    }

    private UUID drone(UUID partnerId, String serial, String review) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO drones (id, partner_id, brand, model_name, serial_number, registration_expiry_date,
                                    review_status)
                VALUES (?, ?, 'DJI', 'T40', ?, ?, ?)
                """, id, partnerId, serial, LocalDate.now().plusYears(1), review);
        return id;
    }
}
