package com.droneapp.flow;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.UUID;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** BPMN M_Thêm Vườn 4 to 4.3 over HTTP against a throwaway PostGIS container. */
class GardenTerrainFlowTest extends AdminFlowTestBase {
    private static final String GARDENS = "/api/v1/gardens";

    private UUID farmer;

    @BeforeEach
    void seed() {
        // Kéo theo cả system_settings (khóa ngoại updated_by), nên mức phụ phí về mặc định trong code
        jdbc.execute("TRUNCATE app_users CASCADE");
        farmer = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, email) VALUES (?, 'FARMER', 'Khách', 'a@x.vn')", farmer);
    }

    @Test
    void savesDraftWithCropAndObstacles() throws Exception {
        String id = id(save(null, "Xoài", true, "[\"POWER_LINE\",\"BUILDING\"]").andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.cropType").value("Xoài"))
                .andExpect(jsonPath("$.difficultTerrain").value(true)));
        mvc.perform(get(GARDENS + "/" + id).with(as(farmer, "FARMER")))
                .andExpect(jsonPath("$.obstacles", containsInAnyOrder("POWER_LINE", "BUILDING")));
    }

    @Test
    void easyTerrainHasNoObstaclesAndTurningItOffClearsThem() throws Exception {
        save(null, "Lúa", false, "[\"TREE\"]").andExpect(jsonPath("$.obstacles", empty()));
        String id = id(save(null, "Lúa", true, "[\"TREE\",\"WATER\"]"));
        save(id, "Lúa", true, "[\"WATER\"]").andExpect(status().isOk())
                .andExpect(jsonPath("$.obstacles", containsInAnyOrder("WATER")));
        save(id, "Lúa", false, "[]").andExpect(jsonPath("$.obstacles", empty()));
    }

    @Test
    void olderAppWithoutObstaclesKeepsStoredOnes() throws Exception {
        String id = id(save(null, "Lúa", true, "[\"TREE\"]"));
        save(id, "Lúa", true, "null").andExpect(jsonPath("$.obstacles", containsInAnyOrder("TREE")));
    }

    @Test
    void customerCanDescribeObstacleInOwnWords() throws Exception {
        String id = id(save(null, "Lúa", true, "[],\"obstacleNote\":\"  Trụ \\\"viễn thông\\\" giữa ruộng \"")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.obstacles", empty())));
        mvc.perform(get(GARDENS + "/" + id).with(as(farmer, "FARMER")))
                .andExpect(jsonPath("$.obstacleNote").value("Trụ \"viễn thông\" giữa ruộng"));
        save(id, "Lúa", true, "null").andExpect(jsonPath("$.obstacleNote").value("Trụ \"viễn thông\" giữa ruộng"));
        save(id, "Lúa", true, "[\"TREE\"],\"obstacleNote\":\" \"")
                .andExpect(jsonPath("$.obstacleNote").doesNotExist())
                .andExpect(jsonPath("$.obstacles", containsInAnyOrder("TREE")));
        save(id, "Lúa", true, "[],\"obstacleNote\":\"" + "a".repeat(301) + "\"").andExpect(status().isBadRequest());
    }

    @Test
    void unknownObstacleIsRejected() throws Exception {
        save(null, "Lúa", true, "[\"DRAGON\"]").andExpect(status().isBadRequest());
    }

    @Test
    void surchargeRateComesFromTheSettingUsedForPricing() throws Exception {
        rate().andExpect(status().isOk()).andExpect(jsonPath("$.rate").value(0.1));
        jdbc.update("INSERT INTO system_settings (key, value_text, value_type) "
                + "VALUES ('TERRAIN_SURCHARGE_RATE', '0.25', 'NUMBER')");
        try {
            rate().andExpect(jsonPath("$.rate").value(0.25));
        } finally {
            jdbc.update("DELETE FROM system_settings WHERE key = 'TERRAIN_SURCHARGE_RATE'");
        }
        mvc.perform(get(GARDENS + "/terrain-surcharge")).andExpect(status().isUnauthorized());
    }

    private ResultActions rate() throws Exception {
        return mvc.perform(get(GARDENS + "/terrain-surcharge").with(as(farmer, "FARMER")));
    }

    private ResultActions save(String id, String crop, boolean difficult, String obstacles) throws Exception {
        String body = """
                {"name":"Vườn","cropGroup":"%s","cropType":"%s","declaredAreaHa":4.85,"difficultTerrain":%s,
                 "obstacles":%s,"addressText":"Ấp 1","polygonGeoJson":"{\\"type\\":\\"Polygon\\",\\"coordinates\\":
                 [[[105.740,10.040],[105.742,10.040],[105.742,10.042],[105.740,10.042],[105.740,10.040]]]}"}
                """.formatted("Lúa".equals(crop) ? "RICE" : "FRUIT_TREE", crop, difficult, obstacles)
                .replace("\n", "");
        var request = id == null ? post(GARDENS) : patch(GARDENS + "/" + id);
        return mvc.perform(request.with(as(farmer, "FARMER")).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static String id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }
}
