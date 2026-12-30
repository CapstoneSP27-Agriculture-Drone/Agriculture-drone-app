package com.droneapp.flow;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Account list and role changes over HTTP against a throwaway PostGIS container. */
class AdminAccountFlowTest extends AdminFlowTestBase {
    private static final String BASE = "/api/v1/admin/accounts";

    private UUID admin;
    private UUID farmer;
    private UUID company;
    private UUID pilot;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        admin = user("ADMIN", "Quản lý", null, "ql@x.vn", "ACTIVE", null);
        farmer = user("FARMER", "Nông dân", "+84901234567", null, "ACTIVE", null);
        company = user("PARTNER", null, null, "cty@x.vn", "ACTIVE", null);
        jdbc.update("INSERT INTO partner_profiles (user_id, partner_type, display_name, contact_phone, business_name, "
                        + "tax_code, business_license_no, representative_name, "
                        + "verification_status, base_lat, base_lng) "
                        + "VALUES (?, 'BUSINESS', 'Cty', '0909000000', 'Cty', '0300000000', 'GP1', 'Đại diện', "
                        + "'APPROVED', 10.0, 106.0)",
                company);
        pilot = user("PILOT", "Phi công", "+84907777777", null, "LOCKED", company);
    }

    @Test
    void listsFiltersAndSearches() throws Exception {
        list("").andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(4));
        list("?role=PILOT").andExpect(jsonPath("$.items[*].fullName", contains("Phi công")));
        list("?status=LOCKED").andExpect(jsonPath("$.items[*].fullName", contains("Phi công")));
        list("?role=FARMER&status=LOCKED").andExpect(jsonPath("$.items", empty()));
        list("?search=0901234567").andExpect(jsonPath("$.items[*].fullName", contains("Nông dân")));
        list("?search=CTY@").andExpect(jsonPath("$.items[*].email", contains("cty@x.vn")));
        list("?role=BOSS").andExpect(status().isBadRequest());
        jdbc.update("UPDATE app_users SET deleted_at = now() WHERE id = ?", farmer);
        list("?role=FARMER").andExpect(jsonPath("$.items", empty()));
        detail(farmer).andExpect(status().isNotFound());
    }

    @Test
    void promotesAndDemotesWithAnAuditTrail() throws Exception {
        detail(farmer).andExpect(jsonPath("$.assignableRoles", contains("ADMIN")));
        change(admin, farmer, "ADMIN", 0).andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ADMIN")).andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.assignableRoles", contains("FARMER")));
        assertThat(count("audit_logs WHERE action = 'USER_ROLE_CHANGED' AND actor_id = '" + admin + "' AND entity_id = '"
                + farmer + "' AND old_data->>'role' = 'FARMER' AND new_data->>'role' = 'ADMIN' AND note = 'lý do'"))
                .isEqualTo(1);
        // Same role again: nothing happens.
        change(admin, farmer, "ADMIN", 1).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1));
        change(admin, farmer, "FARMER", 1).andExpect(status().isOk()).andExpect(jsonPath("$.role").value("FARMER"));
        assertThat(count("audit_logs")).isEqualTo(2);
    }

    @Test
    void refusesRolesTheAccountCannotHold() throws Exception {
        refused(change(admin, farmer, "PARTNER", 0), "PARTNER_PROFILE_REQUIRED");
        refused(change(admin, farmer, "PILOT", 0), "ROLE_NOT_ASSIGNABLE");
        refused(change(admin, pilot, "ADMIN", 0), "ACCOUNT_NOT_ACTIVE");
        refused(change(admin, farmer, "ADMIN", 9), "ACCOUNT_CHANGED");
        refused(change(admin, admin, "FARMER", 0), "CANNOT_CHANGE_OWN_ROLE");
        detail(admin).andExpect(jsonPath("$.assignableRoles", empty()));
        change(admin, UUID.randomUUID(), "ADMIN", 0).andExpect(status().isNotFound());
        mvc.perform(patch(BASE + "/" + farmer + "/role").with(as(admin, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ADMIN\"}")).andExpect(status().isBadRequest());
        assertThat(count("audit_logs")).isZero();
    }

    @Test
    void aPilotLeavesTheCompanyAndAPartnerCanComeBack() throws Exception {
        change(admin, pilot, "FARMER", 0).andExpect(status().isOk());
        assertThat(count("app_users WHERE id = '" + pilot + "' AND partner_id IS NULL")).isEqualTo(1);
        detail(company).andExpect(jsonPath("$.assignableRoles", containsInAnyOrder("FARMER", "ADMIN")));
        change(admin, company, "FARMER", 0).andExpect(status().isOk());
        // A profile still waiting for review does not give the role; approving it is the partner review's job.
        jdbc.update("UPDATE partner_profiles SET verification_status = 'PENDING' WHERE user_id = ?", company);
        refused(change(admin, company, "PARTNER", 1), "PARTNER_PROFILE_REQUIRED");
        jdbc.update("UPDATE partner_profiles SET verification_status = 'APPROVED' WHERE user_id = ?", company);
        change(admin, company, "PARTNER", 1).andExpect(status().isOk()).andExpect(jsonPath("$.role").value("PARTNER"));
    }

    @Test
    void twoAdminsDemotingEachOtherLeaveOne() throws Exception {
        UUID other = user("ADMIN", "Quản lý 2", null, "ql2@x.vn", "ACTIVE", null);
        try (var pool = Executors.newFixedThreadPool(2)) {
            List<Callable<Integer>> calls = List.of(
                    () -> change(admin, other, "FARMER", 0).andReturn().getResponse().getStatus(),
                    () -> change(other, admin, "FARMER", 0).andReturn().getResponse().getStatus());
            var results = pool.invokeAll(calls);
            assertThat(List.of(results.get(0).get(), results.get(1).get())).containsExactlyInAnyOrder(200, 403);
        }
        assertThat(count("app_users WHERE role = 'ADMIN'")).isEqualTo(1);
    }

    @Test
    void onlyAdminsHaveAccess() throws Exception {
        mvc.perform(get(BASE)).andExpect(status().isUnauthorized());
        mvc.perform(get(BASE).with(as(farmer, "FARMER"))).andExpect(status().isForbidden());
        mvc.perform(patch(BASE + "/" + farmer + "/role").with(as(farmer, "FARMER"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ADMIN\",\"version\":0}"))
                .andExpect(status().isForbidden());
    }

    private ResultActions list(String query) throws Exception {
        return mvc.perform(get(BASE + query).with(as(admin, "ADMIN")));
    }

    private ResultActions detail(UUID id) throws Exception {
        return mvc.perform(get(BASE + "/" + id).with(as(admin, "ADMIN")));
    }

    private ResultActions change(UUID actor, UUID id, String role, long version) throws Exception {
        return mvc.perform(patch(BASE + "/" + id + "/role").with(as(actor, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"" + role + "\",\"reason\":\" lý do \",\"version\":" + version + "}"));
    }

    private static void refused(ResultActions result, String code) throws Exception {
        result.andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(code));
    }

    private UUID user(String role, String name, String phone, String email, String status, UUID partnerId) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, phone, email, status, partner_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
                id, role, name, phone, email, status, partnerId);
        return id;
    }
}
