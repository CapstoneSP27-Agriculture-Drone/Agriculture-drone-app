package com.droneapp.flow;

import com.droneapp.shared.storage.StorageKeys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Locale;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.aMapWithSize;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** BPMN M_Thêm Vườn 6 to 7.2 over HTTP against a throwaway PostGIS container. */
class GardenSubmitFlowTest extends AdminFlowTestBase {
    private static final String SQUARE = box(105.740, 10.040, 105.742, 10.042);

    private UUID farmer;
    private UUID neighbour;
    private UUID draft;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        jdbc.execute("TRUNCATE no_fly_zones CASCADE");
        farmer = user("a@x.vn", "APPROVED");
        neighbour = user("b@x.vn", "APPROVED");
        draft = garden(farmer, "Của tôi", "DRAFT", SQUARE);
    }

    @Test
    void completeGardenGoesToReview() throws Exception {
        photos(draft, 2, true);
        submit(farmer, draft).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING_REVIEW"));
        assertThat(statusOf(draft)).isEqualTo("PENDING_REVIEW");
    }

    @Test
    void missingKycIsReported() throws Exception {
        photos(draft, 2, true);
        for (String kyc : new String[]{"UNSUBMITTED", "PENDING", "REJECTED"}) {
            jdbc.update("UPDATE app_users SET kyc_status = ? WHERE id = ?", kyc, farmer);
            submit(farmer, draft).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("KYC_REQUIRED"))
                    .andExpect(jsonPath("$.fieldErrors", aMapWithSize(1)));
        }
        assertThat(statusOf(draft)).isEqualTo("DRAFT");
    }

    @Test
    void onlyPhotosInsideTheBoundaryCount() throws Exception {
        photos(draft, 1, true);
        photos(draft, 3, false);
        submit(farmer, draft).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_GARDEN_PHOTOS"))
                .andExpect(jsonPath("$.message", containsString("1/2")));
        photos(draft, 1, true);
        submit(farmer, draft).andExpect(status().isOk());
    }

    @Test
    void zoneCreatedAfterTheDraftWasSavedBlocks() throws Exception {
        photos(draft, 2, true);
        zone();
        submit(farmer, draft).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("NO_FLY_ZONE_VIOLATION"));
        assertThat(statusOf(draft)).isEqualTo("DRAFT");
    }

    @Test
    void secondOfTwoOverlappingDraftsIsBlockedWithoutNamingTheOtherGarden() throws Exception {
        UUID theirs = garden(neighbour, "Vườn Bí Mật", "DRAFT", SQUARE);
        photos(draft, 2, true);
        photos(theirs, 2, true);
        submit(neighbour, theirs).andExpect(status().isOk());
        submit(farmer, draft).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("GARDEN_OVERLAP"))
                .andExpect(content().string(not(containsString("Bí Mật"))));
        assertThat(statusOf(draft)).isEqualTo("DRAFT");

        jdbc.update("UPDATE fields SET review_status = 'REJECTED' WHERE id = ?", theirs);
        submit(farmer, draft).andExpect(status().isOk());
    }

    @Test
    void everyMissingItemIsReportedAtOnce() throws Exception {
        jdbc.update("UPDATE app_users SET kyc_status = 'UNSUBMITTED' WHERE id = ?", farmer);
        zone();
        garden(neighbour, "Hàng xóm", "APPROVED", SQUARE);
        garden(farmer, "Ruộng cũ", "APPROVED", SQUARE);
        submit(farmer, draft).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("KYC_REQUIRED"))
                .andExpect(jsonPath("$.fieldErrors", aMapWithSize(4)))
                .andExpect(jsonPath("$.fieldErrors.NO_FLY_ZONE_VIOLATION").exists())
                .andExpect(jsonPath("$.fieldErrors.GARDEN_OVERLAP", containsString("khách hàng khác")))
                .andExpect(jsonPath("$.fieldErrors.GARDEN_OVERLAP", containsString("Ruộng cũ")))
                .andExpect(jsonPath("$.fieldErrors.INSUFFICIENT_GARDEN_PHOTOS", containsString("0/2")));
    }

    @Test
    void rejectedAndPendingGardensCanBeSubmittedAgainButNotByOthers() throws Exception {
        photos(draft, 2, true);
        jdbc.update("UPDATE fields SET review_status = 'REJECTED', rejection_reason = 'Ảnh mờ' WHERE id = ?", draft);
        submit(neighbour, draft).andExpect(status().isForbidden());
        submit(farmer, draft).andExpect(status().isOk());
        submit(farmer, draft).andExpect(status().isOk());
        assertThat(statusOf(draft)).isEqualTo("PENDING_REVIEW");
    }

    @Test
    void pendingGardenIsLockedUntilWithdrawnThenCanBeEditedAndSentAgain() throws Exception {
        photos(draft, 2, true);
        when(storage.exists(any(), anyString())).thenReturn(true);
        submit(farmer, draft).andExpect(status().isOk());
        UUID photo = jdbc.queryForObject("SELECT id FROM garden_photos LIMIT 1", UUID.class);

        edit(farmer, draft).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("GARDEN_UNDER_REVIEW"));
        addPhoto(farmer, draft).andExpect(status().isConflict());
        mvc.perform(delete("/api/v1/gardens/" + draft + "/photos/" + photo).with(as(farmer, "FARMER")))
                .andExpect(status().isConflict());
        assertThat(count("fields WHERE name = 'Của tôi'")).isEqualTo(1);
        assertThat(count("garden_photos WHERE deleted_at IS NULL")).isEqualTo(2);

        withdraw(neighbour, draft).andExpect(status().isForbidden());
        withdraw(farmer, draft).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.photos.length()").value(2));
        withdraw(farmer, draft).andExpect(status().isOk());
        assertThat(count("audit_logs WHERE action = 'GARDEN_WITHDRAWN'")).isEqualTo(1);

        edit(farmer, draft).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DRAFT"));
        addPhoto(farmer, draft).andExpect(status().isCreated());
        submit(farmer, draft).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING_REVIEW"));
    }

    @Test
    void reviewedGardenCannotBeWithdrawn() throws Exception {
        for (String reviewed : new String[]{"APPROVED", "REJECTED"}) {
            jdbc.update("UPDATE fields SET review_status = ? WHERE id = ?", reviewed, draft);
            withdraw(farmer, draft).andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("GARDEN_ALREADY_REVIEWED"));
            assertThat(statusOf(draft)).isEqualTo(reviewed);
        }
        mvc.perform(post("/api/v1/gardens/" + draft + "/withdraw")).andExpect(status().isUnauthorized());
    }

    private ResultActions withdraw(UUID user, UUID garden) throws Exception {
        return mvc.perform(post("/api/v1/gardens/" + garden + "/withdraw").with(as(user, "FARMER")));
    }

    private ResultActions edit(UUID user, UUID garden) throws Exception {
        return mvc.perform(patch("/api/v1/gardens/" + garden).with(as(user, "FARMER"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Tên mới\",\"cropGroup\":\"RICE\",\"cropType\":\"Lúa\",\"declaredAreaHa\":4.85,"
                        + "\"difficultTerrain\":false,\"addressText\":\"Ấp 1\",\"polygonGeoJson\":\""
                        + SQUARE.replace("\"", "\\\"") + "\"}"));
    }

    private ResultActions addPhoto(UUID user, UUID garden) throws Exception {
        return mvc.perform(post("/api/v1/gardens/" + garden + "/photos").with(as(user, "FARMER"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"storageKey\":\"" + StorageKeys.kycKey(user, "image/jpeg") + "\",\"lat\":10.041,\"lng\":105.741}"));
    }

    private ResultActions submit(UUID user, UUID garden) throws Exception {
        return mvc.perform(post("/api/v1/gardens/" + garden + "/submit").with(as(user, "FARMER")));
    }

    private String statusOf(UUID garden) {
        return jdbc.queryForObject("SELECT review_status FROM fields WHERE id = ?", String.class, garden);
    }

    private UUID user(String email, String kyc) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, email, kyc_status) VALUES (?, 'FARMER', 'Khách', ?, ?)",
                id, email, kyc);
        return id;
    }

    private UUID garden(UUID owner, String name, String status, String polygon) {
        UUID farm = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO farms (id, farmer_id, name) VALUES (?, ?, 'Nông trại')", farm, owner);
        jdbc.update("INSERT INTO fields (id, farm_id, code, name, boundary_geojson, review_status) "
                + "VALUES (?, ?, ?, ?, ?::jsonb, ?)", id, farm, id.toString().substring(0, 8), name, polygon, status);
        return id;
    }

    private void photos(UUID garden, int count, boolean inside) {
        for (int i = 0; i < count; i++) {
            jdbc.update("INSERT INTO garden_photos (field_id, uploaded_by, storage_key, lat, lng, taken_at, inside_polygon) "
                    + "VALUES (?, ?, ?, 10.041, 105.741, now(), ?)", garden, farmer, "k/" + UUID.randomUUID(), inside);
        }
    }

    private void zone() {
        jdbc.update("INSERT INTO no_fly_zones (name, geometry_geojson, valid_from, active) "
                + "VALUES ('Sân bay', ?::jsonb, '2026-01-01', TRUE)", box(105.741, 10.041, 105.744, 10.044));
    }

    private static String box(double west, double south, double east, double north) {
        return String.format(Locale.US, "{\"type\":\"Polygon\",\"coordinates\":[[[%1$f,%2$f],[%3$f,%2$f],[%3$f,%4$f],"
                + "[%1$f,%4$f],[%1$f,%2$f]]]}", west, south, east, north);
    }
}
