package com.droneapp.flow;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Locale;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** BPMN M_Thêm Vườn 3.3 to 3.5 over HTTP against a throwaway PostGIS container. */
class GardenBoundaryFlowTest extends AdminFlowTestBase {
    private static final String CHECK = "/api/v1/gardens/boundary-check";
    /** About 4.85 ha. */
    private static final String SQUARE = box(105.740, 10.040, 105.742, 10.042);

    private UUID farmer;
    private UUID neighbour;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        jdbc.execute("TRUNCATE no_fly_zones CASCADE");
        farmer = user("a@x.vn");
        neighbour = user("b@x.vn");
    }

    @Test
    void cleanBoundaryIsMeasuredWithoutIssues() throws Exception {
        check(farmer, null, 4.85, SQUARE).andExpect(status().isOk())
                .andExpect(jsonPath("$.issues", empty()))
                .andExpect(jsonPath("$.areaMismatchFlagged").value(false));
    }

    @Test
    void mismatchIsRelativeToMeasuredAreaAndNeverBlocks() throws Exception {
        double measured = measured();
        check(farmer, null, measured * 1.19, SQUARE).andExpect(jsonPath("$.areaMismatchFlagged").value(false));
        check(farmer, null, measured * 1.22, SQUARE).andExpect(jsonPath("$.areaMismatchFlagged").value(true))
                .andExpect(jsonPath("$.issues", empty()));
        check(farmer, null, measured * 0.82, SQUARE).andExpect(jsonPath("$.areaMismatchFlagged").value(false));
        check(farmer, null, measured * 0.78, SQUARE).andExpect(jsonPath("$.areaMismatchFlagged").value(true));
        save(farmer, null, measured * 1.5, SQUARE).andExpect(status().isCreated())
                .andExpect(jsonPath("$.areaMismatchFlagged").value(true))
                .andExpect(jsonPath("$.areaMismatchRatio").value(0.5));
    }

    @Test
    void hugeMismatchStillSaves() throws Exception {
        save(farmer, null, 5000, box(105.740, 10.040, 105.74005, 10.04005)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.areaMismatchFlagged").value(true));
    }

    @Test
    void activeNoFlyZoneBlocksCheckAndSave() throws Exception {
        zone("Sân bay", "2026-01-01", null, true);
        check(farmer, null, 4.85, SQUARE).andExpect(status().isOk())
                .andExpect(jsonPath("$.issues[*].code", contains("NO_FLY_ZONE_VIOLATION")))
                .andExpect(jsonPath("$.issues[0].message", containsString("Sân bay")));
        save(farmer, null, 4.85, SQUARE).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("NO_FLY_ZONE_VIOLATION"));
        assertThat(count("fields")).isZero();
    }

    @Test
    void expiredOrDisabledNoFlyZoneIsIgnored() throws Exception {
        zone("Đã hết hạn", "2020-01-01", "2020-02-01", true);
        zone("Đã tắt", "2020-01-01", null, false);
        check(farmer, null, 4.85, SQUARE).andExpect(jsonPath("$.issues", empty()));
    }

    @Test
    void overlapWithOwnGardenNamesItAndStrangersGardenStaysAnonymous() throws Exception {
        garden(farmer, "Vườn Xoài", "APPROVED", box(105.741, 10.041, 105.743, 10.043));
        garden(neighbour, "Vườn Bí Mật", "PENDING_REVIEW", box(105.739, 10.039, 105.741, 10.041));
        check(farmer, null, 4.85, SQUARE)
                .andExpect(jsonPath("$.issues[*].code", contains("GARDEN_OVERLAP", "GARDEN_OVERLAP")))
                .andExpect(content().string(containsString("Vườn Xoài")))
                .andExpect(content().string(not(containsString("Bí Mật"))));
        save(farmer, null, 4.85, SQUARE).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("GARDEN_OVERLAP"));
    }

    @Test
    void gardenFullyInsideAnotherIsAnOverlap() throws Exception {
        garden(neighbour, "Lớn", "APPROVED", box(105.70, 10.00, 105.80, 10.10));
        check(farmer, null, 4.85, SQUARE).andExpect(jsonPath("$.issues[*].code", contains("GARDEN_OVERLAP")));
    }

    @Test
    void draftsRejectedDeletedAndNeighbouringGardensDoNotBlock() throws Exception {
        garden(neighbour, "Nháp", "DRAFT", SQUARE);
        garden(neighbour, "Từ chối", "REJECTED", SQUARE);
        garden(neighbour, "Đã xóa", "APPROVED", SQUARE);
        jdbc.update("UPDATE fields SET deleted_at = now() WHERE name = 'Đã xóa'");
        garden(neighbour, "Chung bờ", "APPROVED", box(105.742, 10.040, 105.744, 10.042));
        // Lấn 2% bề ngang: sai số chấm tay
        garden(neighbour, "Sát bờ", "APPROVED", box(105.738, 10.040, 105.74004, 10.042));
        check(farmer, null, 4.85, SQUARE).andExpect(jsonPath("$.issues", empty()));
    }

    @Test
    void redrawIsNotComparedWithItselfAndUnmovedBoundaryIsNotRechecked() throws Exception {
        UUID mine = garden(farmer, "Của tôi", "APPROVED", SQUARE);
        check(farmer, mine, 4.85, SQUARE).andExpect(jsonPath("$.issues", empty()));

        garden(neighbour, "Đè lên", "APPROVED", SQUARE);
        jdbc.update("UPDATE fields SET review_status = 'DRAFT' WHERE id = ?", mine);
        // Vườn cũ đã chồng từ trước vẫn sửa được tên, nhưng dời ranh mà còn chồng thì bị chặn
        save(farmer, mine, 4.85, SQUARE).andExpect(status().isOk());
        save(farmer, mine, 5, box(105.740, 10.040, 105.7421, 10.0421)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("GARDEN_OVERLAP"));
        save(farmer, mine, 4.85, box(105.750, 10.040, 105.752, 10.042)).andExpect(status().isOk());
    }

    @Test
    void crossedBoundaryGetsClearMessageInsteadOfServerError() throws Exception {
        // Hình số 8 lệch nên diện tích vẫn khác 0
        String bowtie = "{\"type\":\"Polygon\",\"coordinates\":[[[105.740,10.040],[105.743,10.042],"
                + "[105.743,10.040],[105.740,10.041],[105.740,10.040]]]}";
        check(farmer, null, 1, bowtie).andExpect(status().isOk())
                .andExpect(jsonPath("$.issues[*].code", contains("GARDEN_BOUNDARY_SELF_INTERSECTING")));
        save(farmer, null, 1, bowtie).andExpect(status().isUnprocessableEntity());
    }

    @Test
    void doubleTappedCornerIsNotACrossing() throws Exception {
        check(farmer, null, 4.85, "{\"type\":\"Polygon\",\"coordinates\":[[[105.740,10.040],[105.742,10.040],"
                + "[105.742,10.040],[105.742,10.042],[105.740,10.042],[105.740,10.040]]]}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.issues", empty()));
    }

    @Test
    void rejectsForeignGardenBadInputAndAnonymous() throws Exception {
        UUID theirs = garden(neighbour, "Của người khác", "DRAFT", SQUARE);
        check(farmer, theirs, 4.85, SQUARE).andExpect(status().isForbidden());
        check(farmer, null, 0, SQUARE).andExpect(status().isBadRequest());
        check(farmer, null, 1, "{}").andExpect(status().isBadRequest());
        mvc.perform(post(CHECK).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    private double measured() throws Exception {
        String body = check(farmer, null, 1, SQUARE).andReturn().getResponse().getContentAsString();
        return Double.parseDouble(body.replaceAll(".*\"measuredAreaHa\":([0-9.]+).*", "$1"));
    }

    private ResultActions check(UUID user, UUID gardenId, double declared, String polygon) throws Exception {
        String id = gardenId == null ? "null" : "\"" + gardenId + "\"";
        return mvc.perform(post(CHECK).with(as(user, "FARMER")).contentType(MediaType.APPLICATION_JSON)
                .content(String.format(Locale.US, "{\"gardenId\":%s,\"declaredAreaHa\":%.6f,\"polygonGeoJson\":\"%s\"}",
                        id, declared, polygon.replace("\"", "\\\""))));
    }

    private ResultActions save(UUID user, UUID gardenId, double declared, String polygon) throws Exception {
        String body = String.format(Locale.US, "{\"name\":\"Vườn\",\"cropGroup\":\"RICE\",\"cropType\":\"Lúa\","
                        + "\"declaredAreaHa\":%.6f,\"difficultTerrain\":false,\"addressText\":\"Ấp 1\",\"polygonGeoJson\":\"%s\"}",
                declared, polygon.replace("\"", "\\\""));
        var request = gardenId == null ? post("/api/v1/gardens") : patch("/api/v1/gardens/" + gardenId);
        return mvc.perform(request.with(as(user, "FARMER")).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private UUID user(String email) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, email) VALUES (?, 'FARMER', 'Khách', ?)", id, email);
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

    private void zone(String name, String from, String to, boolean active) {
        jdbc.update("INSERT INTO no_fly_zones (name, geometry_geojson, valid_from, valid_to, active) "
                + "VALUES (?, ?::jsonb, ?::date, ?::date, ?)", name, box(105.741, 10.041, 105.744, 10.044), from, to, active);
    }

    private static String box(double west, double south, double east, double north) {
        return String.format(Locale.US, "{\"type\":\"Polygon\",\"coordinates\":[[[%1$f,%2$f],[%3$f,%2$f],[%3$f,%4$f],"
                + "[%1$f,%4$f],[%1$f,%2$f]]]}", west, south, east, north);
    }
}
