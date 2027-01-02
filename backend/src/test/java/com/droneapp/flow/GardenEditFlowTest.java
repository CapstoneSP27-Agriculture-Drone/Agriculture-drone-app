package com.droneapp.flow;

import com.droneapp.shared.storage.StorageKeys;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.aMapWithSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** BPMN M_Thêm Vườn 13 to 13.3: editing a garden that was already approved. */
class GardenEditFlowTest extends AdminFlowTestBase {
    private static final String SQUARE = "{\"type\":\"Polygon\",\"coordinates\":[[[105.740,10.040],[105.742,10.040],"
            + "[105.742,10.042],[105.740,10.042],[105.740,10.040]]]}";
    private static final String BIGGER = SQUARE.replace("105.742", "105.743");
    private static final String FAR = SQUARE.replace("105.74", "105.84");

    private final ObjectMapper mapper = new ObjectMapper();
    private UUID farmer;
    private UUID partner;
    private UUID farm;
    private UUID garden;

    @BeforeEach
    void seed() {
        jdbc.execute("TRUNCATE app_users CASCADE");
        jdbc.execute("TRUNCATE no_fly_zones CASCADE");
        farmer = user("FARMER", "a@x.vn");
        partner = user("PARTNER", "p@x.vn");
        jdbc.update("INSERT INTO partner_profiles (user_id, partner_type, display_name, contact_phone, base_lat, base_lng, "
                + "verification_status) VALUES (?, 'INDIVIDUAL', 'Đối tác', '0909000000', 10.0, 106.0, 'APPROVED')", partner);
        farm = UUID.randomUUID();
        garden = UUID.randomUUID();
        jdbc.update("INSERT INTO farms (id, farmer_id, name) VALUES (?, ?, 'Nông trại')", farm, farmer);
        jdbc.update("INSERT INTO fields (id, farm_id, code, name, crop_group, crop_type, declared_area_ha, address_text, "
                + "boundary_geojson, review_status) VALUES (?, ?, 'V1', 'Ruộng 1', 'RICE', 'Lúa', 4.85, 'Ấp 1', ?::jsonb, 'APPROVED')",
                garden, farm, SQUARE);
        for (int i = 0; i < 2; i++) {
            jdbc.update("INSERT INTO garden_photos (field_id, uploaded_by, storage_key, lat, lng, taken_at, inside_polygon) "
                    + "VALUES (?, ?, ?, 10.041, 105.741, now(), TRUE)", garden, farmer, "k/" + i);
        }
        when(storage.exists(any(), anyString())).thenReturn(true);
    }

    @Test
    void smallEditsAreSavedAndTheGardenStaysApproved() throws Exception {
        edit(Map.of("name", "Ruộng Gò Cao", "note", "Có mương", "declaredAreaHa", 4.9, "addressText", "Ấp 2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.name").value("Ruộng Gò Cao")).andExpect(jsonPath("$.addressText").value("Ấp 2"));
        assertThat(count("audit_logs")).isZero();
    }

    @Test
    void boundaryCropOrTerrainChangesGoBackToReview() throws Exception {
        for (Map<String, Object> change : List.<Map<String, Object>>of(
                Map.of("polygonGeoJson", BIGGER),
                Map.of("cropType", "Xoài", "cropGroup", "FRUIT_TREE"),
                Map.of("difficultTerrain", true, "obstacles", List.of("TREE")))) {
            seed();
            edit(change).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING_REVIEW"));
            assertThat(count("audit_logs WHERE action = 'GARDEN_REQUEUE_AFTER_EDIT'")).isEqualTo(1);
            order().andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("GARDEN_NOT_APPROVED"));
        }
    }

    @Test
    void changeThatFailsTheSubmitChecksIsNotSaved() throws Exception {
        jdbc.update("UPDATE app_users SET kyc_status = 'PENDING' WHERE id = ?", farmer);
        edit(Map.of("polygonGeoJson", FAR, "name", "Tên khác")).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.fieldErrors", aMapWithSize(2)))
                .andExpect(jsonPath("$.fieldErrors.KYC_REQUIRED").exists())
                .andExpect(jsonPath("$.fieldErrors.INSUFFICIENT_GARDEN_PHOTOS").exists());
        jdbc.update("UPDATE app_users SET kyc_status = 'APPROVED' WHERE id = ?", farmer);
        jdbc.update("INSERT INTO no_fly_zones (name, geometry_geojson, valid_from, active) "
                + "VALUES ('Sân bay', ?::jsonb, '2026-01-01', TRUE)", SQUARE);
        edit(Map.of("polygonGeoJson", BIGGER)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.fieldErrors.NO_FLY_ZONE_VIOLATION").exists());
        assertThat(count("fields WHERE name = 'Ruộng 1' AND review_status = 'APPROVED' AND boundary_geojson = '"
                + SQUARE + "'::jsonb")).isEqualTo(1);
        assertThat(count("garden_photos WHERE inside_polygon")).isEqualTo(2);
        assertThat(count("audit_logs")).isZero();
    }

    @Test
    void openOrderAllowsOnlyNameAndNote() throws Exception {
        for (String open : new String[]{"DRAFT", "PENDING_MATCHING", "MATCHING", "QUOTED", "CONTRACT_PENDING",
                "AWAITING_PAYMENT", "PENDING_PARTNER", "AWAITING_DEPOSIT", "SCHEDULED", "IN_PROGRESS",
                "AWAITING_ACCEPTANCE", "PENDING_ACCEPTANCE", "AWAITING_FINAL_PAYMENT", "DISPUTED"}) {
            orderRow(open);
            edit(Map.of("cropType", "Xoài")).andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("GARDEN_HAS_OPEN_ORDER"));
        }
        for (Map<String, Object> change : List.<Map<String, Object>>of(
                Map.of("polygonGeoJson", BIGGER), Map.of("difficultTerrain", true, "obstacles", List.of("TREE")),
                Map.of("declaredAreaHa", 5), Map.of("addressText", "Ấp 9"), Map.of("province", "Cần Thơ"))) {
            edit(change).andExpect(status().isConflict());
        }
        UUID photo = jdbc.queryForObject("SELECT id FROM garden_photos LIMIT 1", UUID.class);
        mvc.perform(delete("/api/v1/gardens/" + garden + "/photos/" + photo).with(as(farmer, "FARMER")))
                .andExpect(status().isConflict());
        mvc.perform(post("/api/v1/gardens/" + garden + "/photos").with(as(farmer, "FARMER"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"storageKey\":\""
                        + StorageKeys.kycKey(farmer, "image/jpeg") + "\",\"lat\":10.041,\"lng\":105.741}"))
                .andExpect(status().isConflict());

        edit(Map.of("name", "Ruộng Gò Cao", "note", "Có mương")).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED")).andExpect(jsonPath("$.lockedByOrder").value(true))
                .andExpect(jsonPath("$.name").value("Ruộng Gò Cao")).andExpect(jsonPath("$.note").value("Có mương"));
    }

    @Test
    void finishedOrdersDoNotLockTheGarden() throws Exception {
        for (String closed : new String[]{"COMPLETED", "CANCELLED", "NO_PARTNER_FOUND", "EXPIRED"}) {
            orderRow(closed);
        }
        mvc.perform(get("/api/v1/gardens").with(as(farmer, "FARMER"))).andExpect(jsonPath("$[0].lockedByOrder").value(false));
        edit(Map.of("cropType", "Xoài", "cropGroup", "FRUIT_TREE")).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_REVIEW"));
    }

    /** The admin may have settled on a terrain that does not match the declared obstacles. */
    @Test
    void renamingKeepsTheTerrainTheAdminSettledOn() throws Exception {
        jdbc.update("UPDATE fields SET obstacles_geojson = ?::jsonb", "{\"type\":\"FeatureCollection\",\"features\":["
                + "{\"type\":\"Feature\",\"geometry\":null,\"properties\":{\"obstacle_type\":\"TREE\"}}]}");
        edit(Map.of("name", "A1")).andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.obstacles[0]").value("TREE"));

        jdbc.update("UPDATE fields SET difficult_terrain = TRUE, obstacles_geojson = NULL");
        edit(Map.of("name", "A2", "difficultTerrain", true)).andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.difficultTerrain").value(true));
        edit(Map.of("difficultTerrain", false)).andExpect(jsonPath("$.status").value("PENDING_REVIEW"));
    }

    /** The whole way over HTTP: ordering locks the garden, cancelling the order unlocks it. */
    @Test
    void placingAnOrderLocksTheGardenAndCancellingUnlocksIt() throws Exception {
        jdbc.update("UPDATE fields SET centroid_lat = 10.041, centroid_lng = 105.741, measured_area_ha = 4.85");
        jdbc.update("UPDATE partner_profiles SET service_radius_km = 300");
        jdbc.update("INSERT INTO partner_documents (partner_id, pilot_user_id, document_type, storage_key, expiry_date, review_status) "
                + "VALUES (?, ?, 'UAV_PILOT_LICENSE', 'k/license', '2100-01-01', 'APPROVED')", partner, partner);
        jdbc.update("INSERT INTO drones (partner_id, brand, model_name, serial_number, registration_expiry_date, "
                + "productivity_ha_per_hour, review_status) VALUES (?, 'DJI', 'T40', 'S1', '2100-01-01', 20, 'APPROVED')", partner);

        String order = order().andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING_PARTNER"))
                .andReturn().getResponse().getContentAsString();
        mine().andExpect(jsonPath("$[0].status").value("APPROVED")).andExpect(jsonPath("$[0].lockedByOrder").value(true));
        edit(Map.of("cropType", "Xoài", "cropGroup", "FRUIT_TREE")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("GARDEN_HAS_OPEN_ORDER"));
        edit(Map.of("name", "Ruộng Gò Cao", "note", "Có mương")).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        mvc.perform(post("/api/v1/orders/" + mapper.readTree(order).get("id").asText() + "/cancel")
                .with(as(farmer, "FARMER"))).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        mine().andExpect(jsonPath("$[0].lockedByOrder").value(false));
        edit(Map.of("cropType", "Xoài", "cropGroup", "FRUIT_TREE")).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_REVIEW"));
    }

    private ResultActions mine() throws Exception {
        return mvc.perform(get("/api/v1/gardens").with(as(farmer, "FARMER"))).andExpect(status().isOk());
    }

    private ResultActions edit(Map<String, Object> changes) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>(Map.of("name", "Ruộng 1", "cropGroup", "RICE", "cropType", "Lúa",
                "declaredAreaHa", 4.85, "difficultTerrain", false, "obstacles", List.of(), "addressText", "Ấp 1",
                "polygonGeoJson", SQUARE));
        body.putAll(changes);
        return mvc.perform(patch("/api/v1/gardens/" + garden).with(as(farmer, "FARMER"))
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }

    private ResultActions order() throws Exception {
        return mvc.perform(post("/api/v1/orders").with(as(farmer, "FARMER")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fieldId\":\"" + garden + "\",\"flightDate\":\"2099-01-01\"}"));
    }

    private void orderRow(String value) {
        jdbc.update("DELETE FROM service_orders WHERE status NOT IN ('COMPLETED', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED')");
        jdbc.update("INSERT INTO service_orders (order_code, farmer_id, farm_id, field_id, partner_id, order_type, status, "
                + "preferred_start_date, preferred_end_date, service_lat, service_lng, total_area_ha, contact_phone, "
                + "cancelled_at, cancellation_source) VALUES (?, ?, ?, ?, ?, 'SINGLE_TASK', ?, '2027-02-01', '2027-02-01', "
                + "10.041, 105.741, 4.85, '0909000000', now(), 'FARMER')",
                UUID.randomUUID().toString().substring(0, 12), farmer, farm, garden, partner, value);
    }

    private UUID user(String role, String email) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO app_users (id, role, full_name, email, kyc_status) VALUES (?, ?, 'Người dùng', ?, 'APPROVED')",
                id, role, email);
        return id;
    }
}
