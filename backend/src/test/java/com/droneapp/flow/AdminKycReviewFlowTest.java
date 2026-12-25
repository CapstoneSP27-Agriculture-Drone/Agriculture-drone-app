package com.droneapp.flow;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** KYC review over HTTP against a throwaway PostGIS container. */
class AdminKycReviewFlowTest extends AdminFlowTestBase {
    private static final String BASE = "/api/v1/admin/kyc-submissions";
    private static final Instant T0 = Instant.parse("2026-12-20T00:00:00Z");

    private UUID admin;
    private UUID older;
    private UUID newer;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        admin = user("ADMIN", "Admin", "+84909999999", "admin@x.vn", null, "UNSUBMITTED", 0);
        newer = user("FARMER", "Mới", null, "moi_1@x.vn", "092098000002", "PENDING", 20);
        older = user("FARMER", "Cũ", "+84901234567", "cu@x.vn", "092098000001", "PENDING", 10);
        user("FARMER", "Từ chối", "+84901234000", "tc@x.vn", "092098000003", "REJECTED", 5);
        user("FARMER", "Chưa nộp", "+84901234111", "cn@x.vn", null, "UNSUBMITTED", 1);
    }

    @Test
    void listDefaultsToPendingOldestFirstAndFiltersByStatus() throws Exception {
        list("").andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].fullName", contains("Cũ", "Mới")))
                .andExpect(jsonPath("$.items[0].role").value("FARMER"))
                .andExpect(jsonPath("$.totalElements").value(2));
        list("?size=1&page=1").andExpect(jsonPath("$.items[*].fullName", contains("Mới")))
                .andExpect(jsonPath("$.totalPages").value(2));
        list("?status=REJECTED").andExpect(jsonPath("$.items[*].fullName", contains("Từ chối")));
        list("?status=APPROVED").andExpect(jsonPath("$.items", empty()));
        list("?status=UNSUBMITTED").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_KYC_STATUS"));
        list("?size=101").andExpect(status().isBadRequest());
    }

    @Test
    void searchesByPhoneEmailAndIdNumberWithinTheStatus() throws Exception {
        for (String term : new String[]{"0901234567", "0901", "+84901234567", "0901 234 567", "4567", "CU@x", "092098000001"}) {
            search(term).andExpect(status().isOk())
                    .andExpect(jsonPath("$.items[*].fullName", contains("Cũ")));
        }
        // LIKE wildcards are literal, and digits inside an email do not match phones.
        search("i_1").andExpect(jsonPath("$.items[*].fullName", contains("Mới")));
        search("%").andExpect(jsonPath("$.items", empty()));
        search("_").andExpect(jsonPath("$.items[*].fullName", contains("Mới")));
        search("0999").andExpect(jsonPath("$.items", empty()));
    }

    @Test
    void approvesOnceAndRecordsAuditAndNotification() throws Exception {
        mvc.perform(get(BASE + "/" + older).with(as(admin, "ADMIN"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.idFrontKey").value("front"))
                .andExpect(jsonPath("$.version").value(0));

        review(older, "{\"decision\":\"APPROVED\",\"version\":0}").andExpect(status().isOk())
                .andExpect(jsonPath("$.kycStatus").value("APPROVED"))
                .andExpect(jsonPath("$.reviewedByName").value("Admin"))
                .andExpect(jsonPath("$.version").value(1));
        assertThat(count("audit_logs WHERE action = 'USER_KYC_APPROVED' AND ip_address IS NOT NULL")).isEqualTo(1);
        assertThat(count("notifications WHERE type = 'KYC_APPROVED'")).isEqualTo(1);

        review(older, "{\"decision\":\"REJECTED\",\"reason\":\"x\",\"version\":1}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("KYC_ALREADY_REVIEWED"));
        assertThat(count("audit_logs")).isEqualTo(1);
        list("").andExpect(jsonPath("$.items[*].fullName", contains("Mới")));
    }

    @Test
    void rejectionNeedsAReason() throws Exception {
        review(older, "{\"decision\":\"REJECTED\",\"reason\":\" \",\"version\":0}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("REJECTION_REASON_REQUIRED"));
        assertThat(count("audit_logs")).isZero();

        review(older, "{\"decision\":\"REJECTED\",\"reason\":\"Ảnh mờ\",\"version\":0}").andExpect(status().isOk())
                .andExpect(jsonPath("$.kycStatus").value("REJECTED"))
                .andExpect(jsonPath("$.reviewNote").value("Ảnh mờ"));
        assertThat(count("audit_logs WHERE action = 'USER_KYC_REJECTED' AND note = 'Ảnh mờ'")).isEqualTo(1);
    }

    @Test
    void refusesAChangedMissingOrUnsubmittedSubmission() throws Exception {
        jdbc.update("UPDATE app_users SET kyc_front_key = 'new', version = version + 1 WHERE id = ?", older);
        review(older, "{\"decision\":\"APPROVED\",\"version\":0}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("KYC_SUBMISSION_CHANGED"));
        review(older, "{\"decision\":\"APPROVED\"}").andExpect(status().isBadRequest());
        review(UUID.randomUUID(), "{\"decision\":\"APPROVED\",\"version\":0}").andExpect(status().isNotFound());
        review(admin, "{\"decision\":\"APPROVED\",\"version\":0}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("KYC_NOT_SUBMITTED"));
        assertThat(count("audit_logs")).isZero();
    }

    @Test
    void onlyAdminsHaveAccess() throws Exception {
        mvc.perform(get(BASE)).andExpect(status().isUnauthorized());
        mvc.perform(get(BASE).with(as(newer, "FARMER"))).andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/" + older + "/review").with(as(newer, "FARMER"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"APPROVED\",\"version\":0}"))
                .andExpect(status().isForbidden());
    }

    private ResultActions list(String query) throws Exception {
        return mvc.perform(get(BASE + query).with(as(admin, "ADMIN")));
    }

    private ResultActions search(String term) throws Exception {
        return mvc.perform(get(BASE).param("search", term).with(as(admin, "ADMIN")));
    }

    private ResultActions review(UUID userId, String body) throws Exception {
        return mvc.perform(post(BASE + "/" + userId + "/review").with(as(admin, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private UUID user(String role, String name, String phone, String email, String idNumber, String kyc, int minutes) {
        UUID id = UUID.randomUUID();
        boolean submitted = !"UNSUBMITTED".equals(kyc);
        jdbc.update("""
                INSERT INTO app_users (id, role, full_name, phone, email, kyc_id_number, kyc_status,
                                       kyc_front_key, kyc_back_key, kyc_selfie_key, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, role, name, phone, email, idNumber, kyc,
                submitted ? "front" : null, submitted ? "back" : null, submitted ? "selfie" : null,
                Timestamp.from(T0.plusSeconds(minutes * 60L)));
        return id;
    }
}
