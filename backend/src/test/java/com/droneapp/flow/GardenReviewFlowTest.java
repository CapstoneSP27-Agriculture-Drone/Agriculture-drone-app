package com.droneapp.flow;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** BPMN M_Thêm Vườn 8: an admin sees waiting gardens and can only review those still waiting. */
class GardenReviewFlowTest extends AdminFlowTestBase {
    private static final String SQUARE = "{\"type\":\"Polygon\",\"coordinates\":[[[105.740,10.040],[105.742,10.040],"
            + "[105.742,10.042],[105.740,10.042],[105.740,10.040]]]}";

    private UUID admin;
    private UUID farmer;
    private UUID garden;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        jdbc.execute("TRUNCATE no_fly_zones CASCADE");
        admin = user("ADMIN", "admin@x.vn");
        farmer = user("FARMER", "a@x.vn");
        UUID farm = UUID.randomUUID();
        garden = UUID.randomUUID();
        jdbc.update("INSERT INTO farms (id, farmer_id, name) VALUES (?, ?, 'Nông trại')", farm, farmer);
        jdbc.update("INSERT INTO fields (id, farm_id, code, name, crop_type, crop_group, boundary_geojson, review_status) "
                + "VALUES (?, ?, 'V1', 'Vườn mít', 'Mít Thái', 'OTHER', ?::jsonb, 'PENDING_REVIEW')", garden, farm, SQUARE);
    }

    @Test
    void waitingGardenIsListedWithTheCropTheCustomerTyped() throws Exception {
        mvc.perform(get("/api/v1/admin/gardens?page=0&size=100").with(as(admin, "ADMIN"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.items[0].cropType").value("Mít Thái"));
    }

    @Test
    void waitingGardenCanBeApprovedOrRejected() throws Exception {
        review("APPROVED").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        setStatus("PENDING_REVIEW");
        review("REJECTED").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"));
    }

    @Test
    void gardenThatIsNoLongerWaitingIsLeftAsItIs() throws Exception {
        for (String current : new String[]{"DRAFT", "APPROVED", "REJECTED"}) {
            setStatus(current);
            for (String decision : new String[]{"APPROVED", "REJECTED"}) {
                review(decision).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("GARDEN_NOT_PENDING"));
            }
            assertThat(count("fields WHERE review_status = '" + current + "'")).isEqualTo(1);
        }
        assertThat(count("audit_logs")).isZero();
        assertThat(count("notifications")).isZero();
    }

    /** BPMN 9.1: the admin's answer replaces the customer's; the declared obstacles are kept as evidence. */
    @Test
    void adminCanCorrectTheTerrainWhileApproving() throws Exception {
        for (boolean declared : new boolean[]{true, false}) {
            for (Boolean confirmed : new Boolean[]{true, false, null}) {
                setStatus("PENDING_REVIEW");
                jdbc.update("DELETE FROM audit_logs");
                jdbc.update("UPDATE fields SET difficult_terrain = ?, obstacles_geojson = ?::jsonb WHERE id = ?", declared,
                        "{\"type\":\"FeatureCollection\",\"features\":[{\"type\":\"Feature\",\"geometry\":null,"
                                + "\"properties\":{\"obstacle_type\":\"TREE\"}}]}", garden);
                mvc.perform(post("/api/v1/admin/gardens/" + garden + "/review").with(as(admin, "ADMIN"))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"decision\":\"APPROVED\",\"confirmedDifficultTerrain\":" + confirmed
                                        + ",\"reason\":\"Sửa địa hình\"}"))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.status").value("APPROVED"))
                        .andExpect(jsonPath("$.obstacles[0]").value("TREE"))
                        .andExpect(jsonPath("$.difficultTerrain").value(confirmed == null ? declared : confirmed));
                assertThat(count("audit_logs WHERE action = 'GARDEN_APPROVED' AND note = 'Sửa địa hình'")).isEqualTo(1);
            }
        }
    }

    /** BPMN 10.1: the customer is told about a corrected terrain, until the terrain changes again. */
    @Test
    void customerIsToldWhenTheTerrainWasCorrected() throws Exception {
        approve(true).andExpect(jsonPath("$.terrainNotice").value(
                "Vườn \"Vườn mít\" đã được duyệt. Quản lý đã sửa địa hình thành khó, phí bay cộng thêm 10%."));
        mine().andExpect(jsonPath("$[0].status").value("APPROVED"))
                .andExpect(jsonPath("$[0].terrainNotice", containsString("thành khó, phí bay cộng thêm 10%")));
        assertThat(count("notifications WHERE type = 'GARDEN_TERRAIN_SET_HARD'")).isEqualTo(1);

        // Duyệt lại mà không sửa gì: không nhắc lại lần sửa cũ
        setStatus("PENDING_REVIEW");
        approve(true);
        mine().andExpect(jsonPath("$[0].terrainNotice").value(nullValue()));
        assertThat(count("notifications WHERE type = 'GARDEN_APPROVED'")).isEqualTo(1);

        setStatus("PENDING_REVIEW");
        approve(false);
        mine().andExpect(jsonPath("$[0].terrainNotice", containsString("thành bình thường, phí bay không cộng phụ phí")));

        // Khách chỉ sửa tên: địa hình vẫn như quản lý chốt nên lời báo còn đúng
        jdbc.update("UPDATE fields SET name = 'Tên mới' WHERE id = ?", garden);
        mine().andExpect(jsonPath("$[0].terrainNotice", containsString("thành bình thường")));
        jdbc.update("UPDATE fields SET difficult_terrain = TRUE WHERE id = ?", garden);
        mine().andExpect(jsonPath("$[0].terrainNotice").value(nullValue()));
    }

    private ResultActions approve(boolean difficult) throws Exception {
        return mvc.perform(post("/api/v1/admin/gardens/" + garden + "/review").with(as(admin, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"APPROVED\",\"confirmedDifficultTerrain\":" + difficult + "}"))
                .andExpect(status().isOk());
    }

    private ResultActions mine() throws Exception {
        return mvc.perform(get("/api/v1/gardens").with(as(farmer, "FARMER"))).andExpect(status().isOk());
    }

    @Test
    void onlyAdminsCanReview() throws Exception {
        mvc.perform(post("/api/v1/admin/gardens/" + garden + "/review").with(as(farmer, "FARMER"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"APPROVED\"}"))
                .andExpect(status().isForbidden());
    }

    private ResultActions review(String decision) throws Exception {
        return mvc.perform(post("/api/v1/admin/gardens/" + garden + "/review").with(as(admin, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"" + decision + "\",\"reason\":\"Ảnh mờ\"}"));
    }

    private void setStatus(String value) {
        jdbc.update("UPDATE fields SET review_status = ? WHERE id = ?", value, garden);
    }

    private UUID user(String role, String email) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, email, kyc_status) VALUES (?, ?, 'Người dùng', ?, 'APPROVED')",
                id, role, email);
        return id;
    }
}
