-- =====================================================================================================
-- AgriDrone Marketplace — Initial schema (Flyway V1__init_schema.sql) — SLIM EDITION: 30 tables
-- Platform for providing drone services in smart agriculture
--
-- Stack       : PostgreSQL 16 + PostGIS 3.4 (+ btree_gist) on Supabase; Spring Boot 4 / Java 21; Flyway
-- Auth        : Supabase Auth owns credentials / OTP / sessions / refresh tokens.
--               app_users.id MUST equal auth.users.id (JWT 'sub'); backend only verifies the JWT (JWKS).
-- Primary key : UUID (gen_random_uuid(); app_users.id is assigned from Supabase)
-- Conventions :
--   * snake_case, plural table names; uk_/ck_/ex_/idx_/fk_ prefixes for constraints & indexes
--   * enum-like columns = VARCHAR + CHECK (maps 1-1 to JPA @Enumerated(STRING))
--   * money = NUMERIC(14,0) VND; rates = NUMERIC(5,4) in [0,1]
--   * audit: created_at / updated_at (auto trigger) / deleted_at (soft delete for master data), version (optimistic lock)
--   * GIS input = lat/lng or GeoJSON written by the app; PostGIS columns are GENERATED from them,
--     so JPA never needs Hibernate-Spatial for writes (map generated columns insertable=false, updatable=false)
--   * small "child" collections that are always read/written with their parent live in JSONB
--     (shape documented next to each column) — map with @JdbcTypeCode(SqlTypes.JSON)
--
-- HOW 73 TABLES BECAME 30  (old -> new)
--   Auth (Supabase)     : user_identities, otp_challenges, refresh_tokens            -> removed (Supabase Auth)
--                         user_devices                                               -> app_users.expo_push_token
--                         farmer_profiles                                            -> app_users (province, address_text)
--   Reference           : administrative_areas                                       -> province / address text columns
--   Catalogue           : service_addons + service_addon_applicability               -> services (service_type = 'ADDON')
--                         hardware_module_types                                      -> hardware_groups (module kind = group)
--                         crop_growth_stages, crop_calendar_templates                -> crop_types.growth_stages / calendar_template (JSONB)
--                         knowledge_categories                                       -> knowledge_articles.category
--   Farm                : field_obstacles                                            -> fields.obstacles_geojson
--                         crop_calendar_events + farming_logs + farming_log_materials-> farming_activities (+ materials JSONB)
--   Partner             : pilot_profiles, pilot_invitations                          -> app_users.partner_id (role PILOT)
--                         partner_documents + pilot_certificates                     -> partner_documents
--                         drone_modules                                              -> drones.modules (JSONB)
--                         partner_weekly_schedules, partner_unavailabilities         -> partner_profiles.schedule (JSONB)
--                         partner_wallets, partner_bank_accounts                     -> partner_profiles (wallet_balance, bank_*)
--   Config              : commission_configs, travel_fee_configs, matching_policies,
--                         combo_discount_rules(+_services), contract_templates       -> system_settings (JSON values) / code resources
--   Orders              : order_task_addons, order_agronomy_checks, weather_snapshots-> JSONB columns on order_tasks / service_orders
--                         matching_rounds                                            -> matching_offers.round_no + service_orders.matching_round_no
--                         quote_items                                                -> quotes.line_items (JSONB)
--                         order_status_history                                       -> audit_logs (action = ORDER_STATUS_CHANGED)
--                         order_acceptances                                          -> service_orders.accepted_* columns
--   Contract / money    : contract_signatures                                        -> contracts.farmer_* / partner_* signature columns
--                         payments + escrow_transactions                             -> escrow_holds (pay-in + settlement fields)
--                         dispute_messages                                           -> disputes.messages (JSONB)
--   Execution           : field_checkins                                             -> execution_evidences (type CHECK_IN / CHECK_OUT)
--                         flight_waypoints, flight_coverage_logs                     -> flight_missions (waypoints JSONB + actual result)
--
-- SUPABASE NOTES
--   * Enable PostGIS first (Dashboard -> Database -> Extensions); keep `extensions` in the Flyway connection search_path
--     (Supabase default: "$user", public, extensions).
--   * Run Flyway through the DIRECT connection or the SESSION pooler (port 5432), not the transaction pooler (6543).
--   * Last section enables Row Level Security (no policies) on every table so the public anon key cannot reach
--     them through the Data API. Spring Boot must connect with the `postgres` role (BYPASSRLS).
-- =====================================================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- -----------------------------------------------------------------------------------------------------
-- 0. Helper functions (declared IMMUTABLE so they can back GENERATED columns)
-- -----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_geog_point(p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION)
RETURNS geography LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF p_lat IS NULL OR p_lng IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;
END $$;

-- GeoJSON *geometry object* ({"type":"Polygon","coordinates":[...]}) -> 2D geometry SRID 4326
CREATE OR REPLACE FUNCTION fn_geojson_to_geom(p_geojson JSONB)
RETURNS geometry LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF p_geojson IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(p_geojson::text), 4326));
END $$;

CREATE OR REPLACE FUNCTION fn_geojson_to_multipolygon(p_geojson JSONB)
RETURNS geometry LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF p_geojson IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN ST_Multi(fn_geojson_to_geom(p_geojson));
END $$;

-- Geodesic area (m2) on the WGS84 spheroid — "diện tích tự tính" of a field
CREATE OR REPLACE FUNCTION fn_geojson_area_m2(p_geojson JSONB)
RETURNS NUMERIC LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF p_geojson IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN ROUND(ST_Area(fn_geojson_to_geom(p_geojson)::geography)::NUMERIC, 2);
END $$;

CREATE OR REPLACE FUNCTION fn_geojson_centroid(p_geojson JSONB)
RETURNS geography LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF p_geojson IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN ST_PointOnSurface(fn_geojson_to_geom(p_geojson))::geography;
END $$;

CREATE OR REPLACE FUNCTION fn_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;


-- =====================================================================================================
-- PHÂN HỆ 1. NGƯỜI DÙNG, THÔNG BÁO & HỆ THỐNG                                          (4 tables)
--   Roles: FARMER | PARTNER (owner of an INDIVIDUAL or BUSINESS partner) | PILOT (sub-account of BUSINESS) | ADMIN
-- =====================================================================================================
CREATE TABLE app_users (
    id              UUID PRIMARY KEY,                 -- = auth.users.id (Supabase). No default on purpose.
    full_name       VARCHAR(100),
    phone           VARCHAR(20),                      -- E.164, synced from Supabase on first login
    email           VARCHAR(254),
    avatar_url      TEXT,
    role            VARCHAR(10) NOT NULL CHECK (role IN ('FARMER', 'PARTNER', 'PILOT', 'ADMIN')),
    partner_id      UUID,                             -- PILOT only: the BUSINESS partner that owns this sub-account (FK added below)
    status          VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'LOCKED')),
    locked_reason   TEXT,
    province        VARCHAR(100),
    address_text    TEXT,
    expo_push_token TEXT,                             -- latest device token for expo-notifications
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ,
    version         BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT ck_app_users_pilot_partner CHECK ((role = 'PILOT') = (partner_id IS NOT NULL)),
    CONSTRAINT ck_app_users_contact CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
CREATE UNIQUE INDEX uk_app_users_email ON app_users(lower(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX uk_app_users_phone ON app_users(phone) WHERE phone IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_app_users_role_status ON app_users(role, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_app_users_partner ON app_users(partner_id) WHERE partner_id IS NOT NULL AND deleted_at IS NULL;

-- In-app inbox + push log
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES app_users(id),
    type        VARCHAR(40) NOT NULL,                 -- MATCHING_OFFER, QUOTE_SENT, ESCROW_RELEASED ...
    title       VARCHAR(200) NOT NULL,
    body        TEXT,
    ref_type    VARCHAR(30),                          -- SERVICE_ORDER, MATCHING_OFFER, DISPUTE ...
    ref_id      UUID,
    push_status VARCHAR(10) NOT NULL DEFAULT 'NONE' CHECK (push_status IN ('NONE', 'QUEUED', 'SENT', 'FAILED')),
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id) WHERE read_at IS NULL;

-- Platform configuration. Scalars AND JSON policies (commission, travel fee, matching rounds, combo discounts).
CREATE TABLE system_settings (
    key         VARCHAR(80) PRIMARY KEY,
    value_text  TEXT NOT NULL,
    value_type  VARCHAR(10) NOT NULL CHECK (value_type IN ('STRING', 'NUMBER', 'BOOLEAN', 'JSON')),
    description VARCHAR(255),
    updated_by  UUID REFERENCES app_users(id),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Also serves as the order status history: action = 'ORDER_STATUS_CHANGED', old_data/new_data = {"status": ...}
CREATE TABLE audit_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id    UUID REFERENCES app_users(id),
    actor_type  VARCHAR(10) NOT NULL CHECK (actor_type IN ('FARMER', 'PARTNER', 'PILOT', 'ADMIN', 'SYSTEM')),
    action      VARCHAR(60) NOT NULL,                 -- PARTNER_APPROVED, COMMISSION_CHANGED, ORDER_STATUS_CHANGED, DISPUTE_RESOLVED ...
    entity_type VARCHAR(40) NOT NULL,
    entity_id   UUID,
    old_data    JSONB,
    new_data    JSONB,
    note        TEXT,
    ip_address  VARCHAR(45),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);


-- =====================================================================================================
-- PHÂN HỆ 2. DANH MỤC DỊCH VỤ, CÂY TRỒNG, TRI THỨC & LUẬT NÔNG HỌC                      (5 tables)
--   Cấp 1 hardware_groups -> Cấp 2 services (MAIN) -> Cấp 3 services (ADDON)
-- =====================================================================================================
CREATE TABLE hardware_groups (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code        VARCHAR(40)  NOT NULL UNIQUE,         -- SPRAYING | SPREADING | SURVEYING (also the drone module kind)
    name        VARCHAR(100) NOT NULL,
    description TEXT,
    icon_url    TEXT,
    sort_order  INT NOT NULL DEFAULT 0,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ
);

-- Level 2 (service_type = MAIN): phun thuốc, rải phân, gieo sạ, khảo sát NDVI ...
-- Level 3 (service_type = ADDON): bay đêm, xuất bản đồ NDVI, báo cáo PDF ...; hardware_group_id NULL = applies to any group
CREATE TABLE services (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hardware_group_id        UUID REFERENCES hardware_groups(id),
    service_type             VARCHAR(5)  NOT NULL DEFAULT 'MAIN' CHECK (service_type IN ('MAIN', 'ADDON')),
    code                     VARCHAR(40) NOT NULL UNIQUE,
    name                     VARCHAR(120) NOT NULL,
    description              TEXT,
    pricing_unit             VARCHAR(20) NOT NULL DEFAULT 'PER_HA'
                                 CHECK (pricing_unit IN ('PER_HA', 'PER_ORDER', 'PER_HOUR', 'PERCENT_OF_TASK')),
    reference_price          NUMERIC(14, 0) CHECK (reference_price >= 0),            -- giá tham khảo, partner tự định giá
    reference_rate           NUMERIC(5, 4)  CHECK (reference_rate > 0 AND reference_rate <= 1),   -- PERCENT_OF_TASK add-ons
    min_area_ha              NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (min_area_ha >= 0),
    requires_material        BOOLEAN NOT NULL DEFAULT FALSE,                         -- cần vật tư (thuốc/phân/giống)
    max_wind_speed_ms        NUMERIC(4, 1) CHECK (max_wind_speed_ms > 0),            -- ngưỡng bay an toàn
    max_rain_probability_pct SMALLINT CHECK (max_rain_probability_pct BETWEEN 0 AND 100),
    is_active                BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order               INT NOT NULL DEFAULT 0,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at               TIMESTAMPTZ,
    CONSTRAINT ck_services_group CHECK (service_type = 'ADDON' OR hardware_group_id IS NOT NULL),
    CONSTRAINT ck_services_percent_only_addon CHECK (pricing_unit <> 'PERCENT_OF_TASK' OR service_type = 'ADDON'),
    CONSTRAINT ck_services_pricing CHECK (
        (pricing_unit = 'PERCENT_OF_TASK' AND reference_rate IS NOT NULL)
        OR (pricing_unit <> 'PERCENT_OF_TASK' AND reference_price IS NOT NULL))
);
CREATE INDEX idx_services_group ON services(hardware_group_id, service_type) WHERE is_active AND deleted_at IS NULL;

-- Crops, growth stages and the admin-defined crop calendar template live inside the crop row.
--   growth_stages     : [{"code":"TILLERING","name":"Đẻ nhánh","order":2,"day_from":15,"day_to":40}]
--   calendar_template : [{"day_offset":7,"title":"Phun cỏ","service_code":"SPRAY_HERBICIDE","stage_code":"SEEDLING"}]
CREATE TABLE crop_types (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                  VARCHAR(40)  NOT NULL UNIQUE,   -- RICE, CORN, DURIAN, COFFEE ...
    name                  VARCHAR(100) NOT NULL,
    scientific_name       VARCHAR(150),
    category              VARCHAR(20) NOT NULL CHECK (category IN ('CEREAL', 'FRUIT_TREE', 'INDUSTRIAL', 'VEGETABLE', 'OTHER')),
    typical_duration_days INT CHECK (typical_duration_days > 0),
    growth_stages         JSONB NOT NULL DEFAULT '[]'::jsonb,
    calendar_template     JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active             BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_crop_types_stages CHECK (jsonb_typeof(growth_stages) = 'array'),
    CONSTRAINT ck_crop_types_template CHECK (jsonb_typeof(calendar_template) = 'array')
);

-- Farming knowledge base (category is a plain code, e.g. PESTICIDE_SAFETY, RICE_CARE, DRONE_OPERATION)
CREATE TABLE knowledge_articles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category        VARCHAR(40)  NOT NULL,
    slug            VARCHAR(200) NOT NULL UNIQUE,
    title           VARCHAR(250) NOT NULL,
    summary         VARCHAR(500),
    content         TEXT NOT NULL,                        -- Markdown
    cover_image_url TEXT,
    crop_type_id    UUID REFERENCES crop_types(id),
    service_id      UUID REFERENCES services(id),
    status          VARCHAR(10) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    published_at    TIMESTAMPTZ,
    author_id       UUID NOT NULL REFERENCES app_users(id),
    view_count      BIGINT NOT NULL DEFAULT 0,
    search_vector   TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(content, ''))) STORED,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ,
    CONSTRAINT ck_knowledge_articles_published CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL)
);
CREATE INDEX idx_knowledge_articles_search ON knowledge_articles USING gin (search_vector);
CREATE INDEX idx_knowledge_articles_published ON knowledge_articles(category, published_at DESC)
    WHERE status = 'PUBLISHED' AND deleted_at IS NULL;
CREATE INDEX idx_knowledge_articles_crop ON knowledge_articles(crop_type_id) WHERE crop_type_id IS NOT NULL;
CREATE INDEX idx_knowledge_articles_service ON knowledge_articles(service_id) WHERE service_id IS NOT NULL;

-- Agronomy business rules: warn (WARNING) or block (BLOCK) harmful task combinations
--   TASK_CONFLICT     : service & related_service cannot be in the same order / same day on a field
--   MIN_INTERVAL      : related_service must be >= min_interval_hours after/before service on the same field
--                       (checked against order_tasks AND farming_activities history)
--   STAGE_RESTRICTION : service is harmful at growth_stage_code of crop_type (code from crop_types.growth_stages)
--   WEATHER_LIMIT     : crop-specific weather thresholds overriding services.max_*
CREATE TABLE agronomy_rules (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code                VARCHAR(40)  NOT NULL UNIQUE,
    name                     VARCHAR(200) NOT NULL,
    rule_type                VARCHAR(20)  NOT NULL CHECK (rule_type IN ('TASK_CONFLICT', 'MIN_INTERVAL', 'STAGE_RESTRICTION', 'WEATHER_LIMIT')),
    service_id               UUID NOT NULL REFERENCES services(id),
    related_service_id       UUID REFERENCES services(id),
    crop_type_id             UUID REFERENCES crop_types(id),          -- NULL = áp dụng mọi cây trồng
    growth_stage_code        VARCHAR(40),
    min_interval_hours       INT CHECK (min_interval_hours > 0),
    max_wind_speed_ms        NUMERIC(4, 1) CHECK (max_wind_speed_ms > 0),
    max_rain_probability_pct SMALLINT CHECK (max_rain_probability_pct BETWEEN 0 AND 100),
    max_temperature_c        NUMERIC(4, 1),
    severity                 VARCHAR(10) NOT NULL CHECK (severity IN ('WARNING', 'BLOCK')),
    message                  TEXT NOT NULL,
    recommendation           TEXT,
    knowledge_article_id     UUID REFERENCES knowledge_articles(id),
    is_active                BOOLEAN NOT NULL DEFAULT TRUE,
    created_by               UUID REFERENCES app_users(id),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at               TIMESTAMPTZ,
    CONSTRAINT ck_agronomy_rules_stage_needs_crop CHECK (growth_stage_code IS NULL OR crop_type_id IS NOT NULL),
    CONSTRAINT ck_agronomy_rules_shape CHECK (
        (rule_type = 'TASK_CONFLICT'     AND related_service_id IS NOT NULL AND related_service_id <> service_id)
     OR (rule_type = 'MIN_INTERVAL'      AND related_service_id IS NOT NULL AND min_interval_hours IS NOT NULL)
     OR (rule_type = 'STAGE_RESTRICTION' AND growth_stage_code IS NOT NULL)
     OR (rule_type = 'WEATHER_LIMIT'     AND num_nonnulls(max_wind_speed_ms, max_rain_probability_pct, max_temperature_c) > 0))
);
-- A conflict pair (A,B) == (B,A): only one active row per unordered pair & crop
CREATE UNIQUE INDEX uk_agronomy_rules_conflict_pair ON agronomy_rules (
    LEAST(service_id, related_service_id), GREATEST(service_id, related_service_id),
    COALESCE(crop_type_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE rule_type = 'TASK_CONFLICT' AND deleted_at IS NULL;
CREATE INDEX idx_agronomy_rules_service ON agronomy_rules(service_id) WHERE is_active AND deleted_at IS NULL;
CREATE INDEX idx_agronomy_rules_related ON agronomy_rules(related_service_id) WHERE is_active AND deleted_at IS NULL;


-- =====================================================================================================
-- PHÂN HỆ 3. NÔNG TRẠI, GIS & NHẬT KÝ CANH TÁC                                           (4 tables)
-- =====================================================================================================
CREATE TABLE farms (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id    UUID NOT NULL REFERENCES app_users(id),
    name         VARCHAR(150) NOT NULL,
    province     VARCHAR(100),
    address_text TEXT,
    description  TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at   TIMESTAMPTZ,
    CONSTRAINT uk_farms_id_farmer UNIQUE (id, farmer_id)
);
CREATE INDEX idx_farms_farmer ON farms(farmer_id) WHERE deleted_at IS NULL;

-- Field (thửa ruộng): boundary drawn on satellite map, sent as GeoJSON geometry; area auto-computed.
-- obstacles_geojson = GeoJSON FeatureCollection of obstacles / no-spray zones used by the simulator:
--   {"type":"FeatureCollection","features":[{"type":"Feature","geometry":{...},
--     "properties":{"obstacle_type":"POWER_LINE|TREE|POLE|BUILDING|WATER|NO_SPRAY_ZONE|OTHER","height_m":12}}]}
CREATE TABLE fields (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farm_id          UUID NOT NULL REFERENCES farms(id),
    code             VARCHAR(30)  NOT NULL,
    name             VARCHAR(150) NOT NULL,
    boundary_geojson JSONB NOT NULL,                                                  -- {"type":"Polygon",...}
    boundary         GEOMETRY(Polygon, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(boundary_geojson)) STORED,
    centroid         GEOGRAPHY(Point, 4326)  GENERATED ALWAYS AS (fn_geojson_centroid(boundary_geojson)) STORED,
    area_m2          NUMERIC(14, 2)          GENERATED ALWAYS AS (fn_geojson_area_m2(boundary_geojson)) STORED,
    area_ha          NUMERIC(12, 4)          GENERATED ALWAYS AS (ROUND(fn_geojson_area_m2(boundary_geojson) / 10000, 4)) STORED,
    soil_type        VARCHAR(20) CHECK (soil_type IN ('ALLUVIAL', 'ACID_SULFATE', 'SALINE', 'RED_BASALT', 'GREY', 'SANDY', 'OTHER')),
    irrigation_type  VARCHAR(20) CHECK (irrigation_type IN ('RAINFED', 'CANAL', 'DRIP', 'SPRINKLER', 'OTHER')),
    terrain_type     VARCHAR(20) CHECK (terrain_type IN ('FLAT', 'TERRACED', 'SLOPE', 'MIXED')),
    obstacles_geojson JSONB,
    note             TEXT,
    status           VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ,
    CONSTRAINT ck_fields_boundary_valid CHECK (ST_IsValid(boundary)),
    CONSTRAINT ck_fields_area_positive CHECK (area_m2 > 0),
    CONSTRAINT ck_fields_obstacles CHECK (obstacles_geojson IS NULL OR obstacles_geojson ->> 'type' = 'FeatureCollection'),
    CONSTRAINT uk_fields_id_farm UNIQUE (id, farm_id)
);
CREATE UNIQUE INDEX uk_fields_farm_code ON fields(farm_id, code) WHERE deleted_at IS NULL;
CREATE INDEX idx_fields_boundary ON fields USING gist (boundary);
CREATE INDEX idx_fields_centroid ON fields USING gist (centroid);

-- Crop season on a field (vụ mùa). One field cannot host overlapping non-cancelled seasons.
CREATE TABLE crop_seasons (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id              UUID NOT NULL REFERENCES fields(id),
    crop_type_id          UUID NOT NULL REFERENCES crop_types(id),
    variety               VARCHAR(100),                  -- giống: OM5451, ST25 ...
    season_name           VARCHAR(60),                   -- Đông Xuân 2026-2027
    sowing_date           DATE NOT NULL,
    expected_harvest_date DATE,
    actual_harvest_date   DATE,
    expected_yield_ton    NUMERIC(10, 2) CHECK (expected_yield_ton >= 0),
    actual_yield_ton      NUMERIC(10, 2) CHECK (actual_yield_ton >= 0),
    status                VARCHAR(10) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'HARVESTED', 'CANCELLED')),
    note                  TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_crop_seasons_expected CHECK (expected_harvest_date IS NULL OR expected_harvest_date >= sowing_date),
    CONSTRAINT ck_crop_seasons_actual CHECK (actual_harvest_date IS NULL OR actual_harvest_date >= sowing_date),
    CONSTRAINT uk_crop_seasons_id_field UNIQUE (id, field_id),
    CONSTRAINT ex_crop_seasons_no_overlap EXCLUDE USING gist (
        field_id WITH =,
        daterange(sowing_date, COALESCE(actual_harvest_date, expected_harvest_date), '[]') WITH &&)
        WHERE (status <> 'CANCELLED')
);
CREATE INDEX idx_crop_seasons_field_status ON crop_seasons(field_id, status);

-- ONE timeline per field = crop calendar (PLANNED / ORDERED) + digital farming log (DONE).
--   TEMPLATE : generated from crop_types.calendar_template when a season is created
--   MANUAL   : added by the farmer
--   SYSTEM   : written automatically when an order task completes (order_task_id required; 1 task -> 1 row)
-- materials = [{"material_type":"INSECTICIDE|HERBICIDE|FUNGICIDE|FERTILIZER|SEED|GROWTH_REGULATOR|OTHER",
--               "product_name":"...","active_ingredient":"...","dosage_per_ha":1.5,"total_quantity":30,
--               "unit":"L|ML|KG|G|PACK","supplied_by":"FARMER|PARTNER","pre_harvest_interval_days":14}]
CREATE TABLE farming_activities (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id             UUID NOT NULL REFERENCES fields(id),
    crop_season_id       UUID,
    growth_stage_code    VARCHAR(40),
    activity_type        VARCHAR(20) NOT NULL CHECK (activity_type IN (
                             'DRONE_SERVICE', 'MANUAL_SPRAYING', 'FERTILIZING', 'SEEDING', 'IRRIGATION', 'SURVEY', 'HARVEST', 'OTHER')),
    title                VARCHAR(200) NOT NULL,
    description          TEXT,
    service_id           UUID REFERENCES services(id),            -- dịch vụ drone gợi ý / đã thực hiện
    order_task_id        UUID UNIQUE,                             -- FK added after order_tasks
    source               VARCHAR(10) NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('TEMPLATE', 'MANUAL', 'SYSTEM')),
    status               VARCHAR(10) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ORDERED', 'DONE', 'SKIPPED')),
    planned_date         DATE,
    reminder_days_before SMALLINT NOT NULL DEFAULT 2 CHECK (reminder_days_before >= 0),
    activity_date        DATE,                                    -- actual date (set when DONE)
    performed_by_name    VARCHAR(150),
    materials            JSONB NOT NULL DEFAULT '[]'::jsonb,
    weather_note         VARCHAR(255),
    created_by           UUID REFERENCES app_users(id),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at           TIMESTAMPTZ,
    CONSTRAINT fk_farming_activities_season_field FOREIGN KEY (crop_season_id, field_id) REFERENCES crop_seasons(id, field_id),
    CONSTRAINT ck_farming_activities_dates CHECK (planned_date IS NOT NULL OR activity_date IS NOT NULL),
    CONSTRAINT ck_farming_activities_done CHECK (status <> 'DONE' OR activity_date IS NOT NULL),
    CONSTRAINT ck_farming_activities_system_task CHECK (source <> 'SYSTEM' OR order_task_id IS NOT NULL),
    CONSTRAINT ck_farming_activities_materials CHECK (jsonb_typeof(materials) = 'array')
);
CREATE INDEX idx_farming_activities_season_date ON farming_activities(crop_season_id, planned_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_farming_activities_upcoming ON farming_activities(planned_date) WHERE status = 'PLANNED' AND deleted_at IS NULL;
CREATE INDEX idx_farming_activities_log ON farming_activities(field_id, activity_date DESC) WHERE status = 'DONE' AND deleted_at IS NULL;
CREATE INDEX idx_farming_activities_service ON farming_activities(field_id, service_id, activity_date DESC)
    WHERE status = 'DONE' AND deleted_at IS NULL;                              -- agronomy MIN_INTERVAL history check


-- =====================================================================================================
-- PHÂN HỆ 4. ĐỐI TÁC, THIẾT BỊ & NĂNG LỰC VẬN HÀNH                                       (4 tables)
-- =====================================================================================================
-- partner_profiles.user_id = owner account (role PARTNER).
--   INDIVIDUAL: the owner flies himself.   BUSINESS: owns pilot sub-accounts = app_users(role PILOT, partner_id).
-- schedule  = {"weekly":[{"day":1,"from":"07:00","to":"17:00"}],            -- ISO day 1=Mon..7=Sun
--              "time_off":[{"from":"2026-12-24T00:00:00+07:00","to":"2026-12-26T00:00:00+07:00","reason":"DAY_OFF"}]}
-- Booked jobs are NOT here: they are task_assignments (double-booking is blocked by EXCLUDE constraints).
CREATE TABLE partner_profiles (
    user_id                  UUID PRIMARY KEY REFERENCES app_users(id),
    partner_type             VARCHAR(10) NOT NULL CHECK (partner_type IN ('INDIVIDUAL', 'BUSINESS')),
    display_name             VARCHAR(150) NOT NULL,
    business_name            VARCHAR(200),
    tax_code                 VARCHAR(20),
    business_license_no      VARCHAR(50),
    representative_name      VARCHAR(100),
    contact_phone            VARCHAR(20) NOT NULL,
    contact_email            VARCHAR(254),
    bio                      TEXT,
    province                 VARCHAR(100),
    address_text             TEXT,
    -- base (depot) location + service radius used by matching
    base_lat                 DOUBLE PRECISION CHECK (base_lat BETWEEN -90 AND 90),
    base_lng                 DOUBLE PRECISION CHECK (base_lng BETWEEN -180 AND 180),
    base_location            GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(base_lat, base_lng)) STORED,
    service_radius_km        NUMERIC(6, 2) NOT NULL DEFAULT 20 CHECK (service_radius_km > 0 AND service_radius_km <= 300),
    -- live location (optional, from mobile app)
    current_lat              DOUBLE PRECISION CHECK (current_lat BETWEEN -90 AND 90),
    current_lng              DOUBLE PRECISION CHECK (current_lng BETWEEN -180 AND 180),
    current_location         GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(current_lat, current_lng)) STORED,
    location_updated_at      TIMESTAMPTZ,
    schedule                 JSONB NOT NULL DEFAULT '{"weekly":[],"time_off":[]}'::jsonb,
    -- review & operation
    verification_status      VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    verification_note        TEXT,
    verified_by              UUID REFERENCES app_users(id),
    verified_at              TIMESTAMPTZ,
    availability             VARCHAR(10) NOT NULL DEFAULT 'OFFLINE' CHECK (availability IN ('ONLINE', 'BUSY', 'OFFLINE')),
    operational_status       VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (operational_status IN ('ACTIVE', 'LOWER_PRIORITY', 'SUSPENDED')),
    operational_status_until TIMESTAMPTZ,
    -- denormalized ranking stats (maintained by trigger / jobs) for fast matching ORDER BY
    rating_avg               NUMERIC(3, 2) NOT NULL DEFAULT 0 CHECK (rating_avg BETWEEN 0 AND 5),
    rating_count             INT NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
    completed_order_count    INT NOT NULL DEFAULT 0 CHECK (completed_order_count >= 0),
    -- commission: platform default lives in system_settings 'commission.default_rate'; NULL = use default
    commission_rate_override NUMERIC(5, 4) CHECK (commission_rate_override >= 0 AND commission_rate_override <= 1),
    -- wallet (ledger = wallet_transactions). Change balance ONLY in the same TX that inserts a ledger row,
    -- after SELECT ... FOR UPDATE on this row.
    wallet_balance           NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (wallet_balance >= 0),
    wallet_status            VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (wallet_status IN ('ACTIVE', 'FROZEN')),
    -- payout bank account (one per partner)
    bank_code                VARCHAR(20),
    bank_name                VARCHAR(100),
    bank_account_number      VARCHAR(30),
    bank_account_holder      VARCHAR(100),
    bank_verified_at         TIMESTAMPTZ,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at               TIMESTAMPTZ,
    version                  BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT ck_partner_business_fields CHECK (
        partner_type = 'INDIVIDUAL' OR (business_name IS NOT NULL AND tax_code IS NOT NULL)),
    CONSTRAINT ck_partner_approved_has_base CHECK (
        verification_status <> 'APPROVED' OR (base_lat IS NOT NULL AND base_lng IS NOT NULL)),
    CONSTRAINT ck_partner_bank_all_or_none CHECK (
        num_nonnulls(bank_code, bank_name, bank_account_number, bank_account_holder) IN (0, 4)),
    CONSTRAINT ck_partner_schedule CHECK (jsonb_typeof(schedule) = 'object')
);
CREATE UNIQUE INDEX uk_partner_profiles_tax_code ON partner_profiles(tax_code) WHERE tax_code IS NOT NULL AND deleted_at IS NULL;
-- Matching hot path: only approved, not suspended partners participate
CREATE INDEX idx_partner_profiles_matching_geo ON partner_profiles USING gist (base_location)
    WHERE verification_status = 'APPROVED' AND operational_status <> 'SUSPENDED' AND deleted_at IS NULL;
CREATE INDEX idx_partner_profiles_current_geo ON partner_profiles USING gist (current_location)
    WHERE current_location IS NOT NULL;
CREATE INDEX idx_partner_profiles_review_queue ON partner_profiles(created_at) WHERE verification_status = 'PENDING';

ALTER TABLE app_users
    ADD CONSTRAINT fk_app_users_partner FOREIGN KEY (partner_id) REFERENCES partner_profiles(user_id);

-- Legal documents of the partner (CCCD, giấy phép kinh doanh, bảo hiểm) AND pilot certificates
-- (UAV license, pesticide training ...). pilot_user_id is set for pilot certificates: for an INDIVIDUAL partner
-- it is the owner's own user id. Admin reviews every row.
CREATE TABLE partner_documents (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id        UUID NOT NULL REFERENCES partner_profiles(user_id),
    pilot_user_id     UUID REFERENCES app_users(id),
    document_type     VARCHAR(30) NOT NULL CHECK (document_type IN (
                          'ID_CARD_FRONT', 'ID_CARD_BACK', 'BUSINESS_LICENSE', 'TAX_REGISTRATION', 'LIABILITY_INSURANCE',
                          'UAV_PILOT_LICENSE', 'PESTICIDE_HANDLING', 'MANUFACTURER_TRAINING', 'OTHER')),
    document_no       VARCHAR(60),
    issuing_authority VARCHAR(150),
    issued_date       DATE,
    expiry_date       DATE,
    storage_key       TEXT NOT NULL,                       -- Supabase Storage object key
    review_status     VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
    review_note       TEXT,
    reviewed_by       UUID REFERENCES app_users(id),
    reviewed_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ,
    CONSTRAINT ck_partner_documents_dates CHECK (expiry_date IS NULL OR issued_date IS NULL OR expiry_date >= issued_date),
    CONSTRAINT ck_partner_documents_pilot CHECK (
        document_type NOT IN ('UAV_PILOT_LICENSE', 'PESTICIDE_HANDLING', 'MANUFACTURER_TRAINING') OR pilot_user_id IS NOT NULL)
);
CREATE UNIQUE INDEX uk_partner_documents_license_no ON partner_documents(document_type, document_no)
    WHERE document_type = 'UAV_PILOT_LICENSE' AND document_no IS NOT NULL AND deleted_at IS NULL AND review_status <> 'REJECTED';
CREATE INDEX idx_partner_documents_partner ON partner_documents(partner_id, review_status);
CREATE INDEX idx_partner_documents_pilot ON partner_documents(pilot_user_id, document_type) WHERE pilot_user_id IS NOT NULL;
CREATE INDEX idx_partner_documents_review_queue ON partner_documents(created_at) WHERE review_status = 'PENDING';

-- Drone + its hardware modules (spray tank / spreader hopper / camera). Admin approves the drone with its modules.
-- modules = [{"hardware_group_code":"SPRAYING","serial_number":"TANK-001","tank_capacity_l":40,"swath_width_m":7.5,
--             "flow_rate_l_per_min":12,"status":"ACTIVE"},
--            {"hardware_group_code":"SURVEYING","sensor_spec":"Multispectral 5 band","status":"ACTIVE"}]
--   hopper_capacity_kg is used by SPREADING modules; status = ACTIVE | MAINTENANCE | RETIRED
CREATE TABLE drones (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id            UUID NOT NULL REFERENCES partner_profiles(user_id),
    brand                 VARCHAR(60)  NOT NULL,          -- DJI, XAG, EAVision ...
    model_name            VARCHAR(100) NOT NULL,          -- Agras T50, P100 Pro ...
    serial_number         VARCHAR(80)  NOT NULL,
    registration_no       VARCHAR(60),                    -- số đăng ký / cấp phép bay (nếu có)
    nickname              VARCHAR(60),
    manufacture_year      SMALLINT CHECK (manufacture_year BETWEEN 2010 AND 2100),
    max_takeoff_weight_kg NUMERIC(6, 2) CHECK (max_takeoff_weight_kg > 0),
    max_payload_kg        NUMERIC(6, 2) CHECK (max_payload_kg > 0),
    max_flight_time_min   SMALLINT CHECK (max_flight_time_min > 0),
    battery_count         SMALLINT NOT NULL DEFAULT 1 CHECK (battery_count > 0),
    insurance_expiry_date DATE,
    image_url             TEXT,
    modules               JSONB NOT NULL DEFAULT '[]'::jsonb,
    status                VARCHAR(15) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'INACTIVE', 'RETIRED')),
    review_status         VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    review_note           TEXT,
    reviewed_by           UUID REFERENCES app_users(id),
    reviewed_at           TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at            TIMESTAMPTZ,
    version               BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT uk_drones_serial UNIQUE (brand, serial_number),
    CONSTRAINT ck_drones_modules CHECK (jsonb_typeof(modules) = 'array')
);
CREATE UNIQUE INDEX uk_drones_registration ON drones(registration_no) WHERE registration_no IS NOT NULL;
CREATE INDEX idx_drones_partner_ready ON drones(partner_id)
    WHERE status = 'ACTIVE' AND review_status = 'APPROVED' AND deleted_at IS NULL;
-- Matching: "which ready drones carry an ACTIVE module of group X?"  ->  modules @> '[{"hardware_group_code":"X","status":"ACTIVE"}]'
CREATE INDEX idx_drones_modules ON drones USING gin (modules jsonb_path_ops)
    WHERE status = 'ACTIVE' AND review_status = 'APPROVED' AND deleted_at IS NULL;
CREATE INDEX idx_drones_review_queue ON drones(created_at) WHERE review_status = 'PENDING';

-- Partner price list for services AND add-ons (bảng giá), non-overlapping effective ranges
CREATE TABLE partner_price_lists (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id        UUID NOT NULL REFERENCES partner_profiles(user_id),
    service_id        UUID NOT NULL REFERENCES services(id),
    pricing_unit      VARCHAR(20) NOT NULL CHECK (pricing_unit IN ('PER_HA', 'PER_ORDER', 'PER_HOUR', 'PERCENT_OF_TASK')),
    unit_price        NUMERIC(14, 0) CHECK (unit_price >= 0),
    percent_rate      NUMERIC(5, 4)  CHECK (percent_rate > 0 AND percent_rate <= 1),
    min_charge_amount NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (min_charge_amount >= 0),
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from    TIMESTAMPTZ NOT NULL DEFAULT now(),
    effective_to      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_partner_price_value CHECK (
        (pricing_unit = 'PERCENT_OF_TASK' AND percent_rate IS NOT NULL)
        OR (pricing_unit <> 'PERCENT_OF_TASK' AND unit_price IS NOT NULL)),
    CONSTRAINT ck_partner_price_range CHECK (effective_to IS NULL OR effective_to > effective_from),
    CONSTRAINT ex_partner_price_no_overlap EXCLUDE USING gist (
        partner_id WITH =, service_id WITH =,
        tstzrange(effective_from, effective_to, '[)') WITH &&)
        WHERE (is_active)
);
-- Matching: partners that currently price service X
CREATE INDEX idx_partner_price_lists_service ON partner_price_lists(service_id, partner_id) WHERE is_active;


-- =====================================================================================================
-- PHÂN HỆ 5. ĐƠN HÀNG, BÁO GIÁ & ĐIỀU PHỐI (MATCHING)                                    (5 tables)
--   Order lifecycle:
--   DRAFT -> PENDING_MATCHING -> MATCHING -> QUOTED -> CONTRACT_PENDING -> AWAITING_PAYMENT -> SCHEDULED
--         -> IN_PROGRESS -> AWAITING_ACCEPTANCE -> COMPLETED
--   side exits: CANCELLED | NO_PARTNER_FOUND | EXPIRED | DISPUTED
--   Every status change is also written to audit_logs (action ORDER_STATUS_CHANGED).
--
--   agronomy_checks   = [{"rule_id":"..","order_task_id":"..","related_order_task_id":null,"related_activity_id":null,
--                         "severity":"WARNING|BLOCK","message":"..","outcome":"WARNED|ACKNOWLEDGED|BLOCKED|OVERRIDDEN",
--                         "acknowledged_by":"..","acknowledged_at":"..","checked_at":".."}]
--   weather_snapshots = [{"type":"BOOKING|APPROVAL|PRE_FLIGHT|CHECK_IN","provider":"OPENWEATHER","forecast_for":"..",
--                         "temperature_c":31.5,"wind_speed_ms":3.2,"wind_gust_ms":5.1,"rain_probability_pct":20,
--                         "precipitation_mm":0,"flyability":"FLYABLE|MARGINAL|NOT_FLYABLE","captured_at":".."}]
-- =====================================================================================================
CREATE TABLE service_orders (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code           VARCHAR(20) NOT NULL UNIQUE,
    farmer_id            UUID NOT NULL REFERENCES app_users(id),
    farm_id              UUID NOT NULL,
    partner_id           UUID REFERENCES partner_profiles(user_id),   -- set when an offer is accepted
    order_type           VARCHAR(15) NOT NULL CHECK (order_type IN ('SINGLE_TASK', 'MULTI_TASK')),
    status               VARCHAR(25) NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
                             'DRAFT', 'PENDING_MATCHING', 'MATCHING', 'QUOTED', 'CONTRACT_PENDING', 'AWAITING_PAYMENT',
                             'SCHEDULED', 'IN_PROGRESS', 'AWAITING_ACCEPTANCE', 'COMPLETED',
                             'DISPUTED', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED')),
    preferred_start_date DATE NOT NULL,
    preferred_end_date   DATE NOT NULL,
    preferred_time_slot  VARCHAR(15) NOT NULL DEFAULT 'ANY' CHECK (preferred_time_slot IN ('EARLY_MORNING', 'MORNING', 'AFTERNOON', 'EVENING', 'ANY')),
    -- service point used by matching (normally centroid of the first field)
    service_lat          DOUBLE PRECISION NOT NULL CHECK (service_lat BETWEEN -90 AND 90),
    service_lng          DOUBLE PRECISION NOT NULL CHECK (service_lng BETWEEN -180 AND 180),
    service_location     GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(service_lat, service_lng)) STORED,
    service_province     VARCHAR(100),
    total_area_ha        NUMERIC(10, 4) NOT NULL CHECK (total_area_ha > 0),   -- snapshot = sum(order_tasks.area_ha)
    contact_name         VARCHAR(100),
    contact_phone        VARCHAR(20) NOT NULL,
    note                 TEXT,
    agronomy_checks      JSONB NOT NULL DEFAULT '[]'::jsonb,
    weather_snapshots    JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- matching progress (policy rounds come from system_settings 'matching.rounds')
    matching_round_no    SMALLINT NOT NULL DEFAULT 0 CHECK (matching_round_no >= 0),
    no_partner_reason    VARCHAR(25) CHECK (no_partner_reason IN (
                             'NO_PARTNER_IN_RADIUS', 'NO_HARDWARE_MATCH', 'NO_SERVICE_PRICE', 'NO_AVAILABILITY', 'ALL_SUSPENDED')),
    approved_quote_id    UUID,                              -- FK added after quotes
    scheduled_start_at   TIMESTAMPTZ,
    scheduled_end_at     TIMESTAMPTZ,
    submitted_at         TIMESTAMPTZ,
    matched_at           TIMESTAMPTZ,
    started_at           TIMESTAMPTZ,
    completed_at         TIMESTAMPTZ,
    -- farmer acceptance (nghiệm thu). Rejection does NOT live here: it opens a row in disputes.
    accepted_at          TIMESTAMPTZ,
    accepted_by          UUID REFERENCES app_users(id),     -- NULL when auto-accepted by the system after the timeout
    accepted_is_auto     BOOLEAN NOT NULL DEFAULT FALSE,
    acceptance_comment   TEXT,
    cancelled_at         TIMESTAMPTZ,
    cancelled_by         UUID REFERENCES app_users(id),
    cancellation_source  VARCHAR(10) CHECK (cancellation_source IN ('FARMER', 'PARTNER', 'ADMIN', 'SYSTEM')),
    cancellation_reason  TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    version              BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT fk_service_orders_farm_owner FOREIGN KEY (farm_id, farmer_id) REFERENCES farms(id, farmer_id),
    CONSTRAINT uk_service_orders_id_farm UNIQUE (id, farm_id),
    CONSTRAINT ck_service_orders_dates CHECK (preferred_end_date >= preferred_start_date),
    CONSTRAINT ck_service_orders_schedule CHECK (scheduled_end_at IS NULL OR scheduled_end_at > scheduled_start_at),
    CONSTRAINT ck_service_orders_partner_after_match CHECK (
        status IN ('DRAFT', 'PENDING_MATCHING', 'MATCHING', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED') OR partner_id IS NOT NULL),
    CONSTRAINT ck_service_orders_cancel CHECK (status <> 'CANCELLED' OR (cancelled_at IS NOT NULL AND cancellation_source IS NOT NULL)),
    CONSTRAINT ck_service_orders_accept CHECK (accepted_at IS NULL OR accepted_is_auto OR accepted_by IS NOT NULL),
    CONSTRAINT ck_service_orders_jsonb CHECK (jsonb_typeof(agronomy_checks) = 'array' AND jsonb_typeof(weather_snapshots) = 'array')
);
CREATE INDEX idx_service_orders_farmer_status_created ON service_orders(farmer_id, status, created_at DESC, id DESC);
CREATE INDEX idx_service_orders_partner_status ON service_orders(partner_id, status, scheduled_start_at) WHERE partner_id IS NOT NULL;
CREATE INDEX idx_service_orders_status_created ON service_orders(status, created_at)
    WHERE status IN ('PENDING_MATCHING', 'MATCHING', 'QUOTED', 'CONTRACT_PENDING', 'AWAITING_PAYMENT', 'AWAITING_ACCEPTANCE');
CREATE INDEX idx_service_orders_location ON service_orders USING gist (service_location);   -- heat-map / order density
CREATE INDEX idx_service_orders_preferred_dates ON service_orders(preferred_start_date, preferred_end_date)
    WHERE status IN ('PENDING_MATCHING', 'MATCHING');

-- One line per (MAIN sub-service x field). SINGLE_TASK = 1 row, MULTI_TASK = n rows.
-- addons = [{"service_id":"<services.id where service_type='ADDON'>","quantity":1,"note":"bay đêm"}]
CREATE TABLE order_tasks (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID NOT NULL,
    farm_id              UUID NOT NULL,                  -- integrity helper: field must belong to the order's farm
    line_no              SMALLINT NOT NULL CHECK (line_no > 0),
    sequence_no          SMALLINT NOT NULL DEFAULT 1 CHECK (sequence_no > 0),   -- thứ tự thực hiện
    service_id           UUID NOT NULL REFERENCES services(id),
    field_id             UUID NOT NULL,
    crop_season_id       UUID,
    growth_stage_code    VARCHAR(40),                    -- snapshot giai đoạn lúc đặt
    area_ha              NUMERIC(10, 4) NOT NULL CHECK (area_ha > 0),
    planned_date         DATE,
    material_supplied_by VARCHAR(10) NOT NULL DEFAULT 'NONE' CHECK (material_supplied_by IN ('NONE', 'FARMER', 'PARTNER')),
    material_description TEXT,                           -- tên thuốc/phân, liều lượng dự kiến
    addons               JSONB NOT NULL DEFAULT '[]'::jsonb,
    status               VARCHAR(15) NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                             'PENDING', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'CANCELLED')),
    started_at           TIMESTAMPTZ,
    completed_at         TIMESTAMPTZ,
    note                 TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_order_tasks_order_farm FOREIGN KEY (order_id, farm_id) REFERENCES service_orders(id, farm_id) ON DELETE CASCADE,
    CONSTRAINT fk_order_tasks_field_farm FOREIGN KEY (field_id, farm_id) REFERENCES fields(id, farm_id),
    CONSTRAINT fk_order_tasks_season_field FOREIGN KEY (crop_season_id, field_id) REFERENCES crop_seasons(id, field_id),
    CONSTRAINT uk_order_tasks_line UNIQUE (order_id, line_no),
    CONSTRAINT uk_order_tasks_service_field UNIQUE (order_id, service_id, field_id),
    CONSTRAINT ck_order_tasks_material CHECK (material_supplied_by = 'NONE' OR material_description IS NOT NULL),
    CONSTRAINT ck_order_tasks_addons CHECK (jsonb_typeof(addons) = 'array')
);
CREATE INDEX idx_order_tasks_order ON order_tasks(order_id, sequence_no);
CREATE INDEX idx_order_tasks_field_date ON order_tasks(field_id, planned_date);       -- agronomy MIN_INTERVAL check
CREATE INDEX idx_order_tasks_service ON order_tasks(service_id);

ALTER TABLE farming_activities
    ADD CONSTRAINT fk_farming_activities_task FOREIGN KEY (order_task_id) REFERENCES order_tasks(id);

-- Offer sent to a partner = lời mời / phản hồi. round_no is NULL for FARMER_SELECTED / ADMIN_ASSIGN offers.
CREATE TABLE matching_offers (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES service_orders(id),
    partner_id          UUID NOT NULL REFERENCES partner_profiles(user_id),
    source              VARCHAR(20) NOT NULL CHECK (source IN ('AUTO_MATCH', 'FARMER_SELECTED', 'ADMIN_ASSIGN')),
    status              VARCHAR(12) NOT NULL DEFAULT 'OFFERED' CHECK (status IN (
                            'OFFERED', 'ACCEPTED', 'DECLINED', 'TIMEOUT', 'WITHDRAWN', 'SUPERSEDED')),
    round_no            SMALLINT CHECK (round_no >= 1),
    search_radius_km    NUMERIC(6, 2),                  -- radius of the round at offer time (snapshot)
    rank_no             SMALLINT CHECK (rank_no > 0),
    distance_km         NUMERIC(8, 2) NOT NULL CHECK (distance_km >= 0),
    match_score         NUMERIC(6, 4),
    rating_snapshot     NUMERIC(3, 2),
    estimated_amount    NUMERIC(14, 0) CHECK (estimated_amount >= 0),
    offered_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at          TIMESTAMPTZ NOT NULL,
    responded_at        TIMESTAMPTZ,
    decline_reason_code VARCHAR(15) CHECK (decline_reason_code IN ('BUSY', 'TOO_FAR', 'WEATHER', 'NO_EQUIPMENT', 'PRICE', 'OTHER')),
    decline_note        TEXT,
    assigned_by         UUID REFERENCES app_users(id),
    CONSTRAINT ck_matching_offers_response CHECK (status IN ('OFFERED', 'TIMEOUT', 'SUPERSEDED', 'WITHDRAWN') OR responded_at IS NOT NULL),
    CONSTRAINT ck_matching_offers_decline CHECK (status <> 'DECLINED' OR decline_reason_code IS NOT NULL)
);
CREATE UNIQUE INDEX uk_matching_offers_one_open ON matching_offers(order_id, partner_id) WHERE status = 'OFFERED';
CREATE UNIQUE INDEX uk_matching_offers_one_accepted ON matching_offers(order_id) WHERE status = 'ACCEPTED';
CREATE INDEX idx_matching_offers_partner_inbox ON matching_offers(partner_id, status, expires_at);
CREATE INDEX idx_matching_offers_timeout ON matching_offers(expires_at) WHERE status = 'OFFERED';
CREATE INDEX idx_matching_offers_order ON matching_offers(order_id, offered_at);

-- Quotation by the matched partner (revisions). Amount breakdown + invoice lines.
-- line_items = [{"line_no":1,"item_type":"SERVICE|ADDON|TRAVEL|SURCHARGE|DISCOUNT","order_task_id":"..","service_id":"..",
--                "description":"Phun thuốc lúa","quantity":2.5,"unit":"HA|ORDER|HOUR|KM|ITEM","unit_price":150000,
--                "line_amount":375000}]       -- line_amount is always positive; DISCOUNT is subtracted by item_type
-- ADDON lines also carry the add-on's services.id in service_id.
CREATE TABLE quotes (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id              UUID NOT NULL REFERENCES service_orders(id),
    partner_id            UUID NOT NULL REFERENCES partner_profiles(user_id),
    matching_offer_id     UUID REFERENCES matching_offers(id),
    revision_no           INT NOT NULL CHECK (revision_no >= 1),
    status                VARCHAR(12) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'APPROVED', 'DECLINED', 'SUPERSEDED', 'EXPIRED')),
    service_amount        NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (service_amount >= 0),
    addon_amount          NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (addon_amount >= 0),
    travel_fee_amount     NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (travel_fee_amount >= 0),
    surcharge_amount      NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (surcharge_amount >= 0),   -- địa hình, gấp ...
    combo_discount_amount NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (combo_discount_amount >= 0),
    total_amount          NUMERIC(14, 0) NOT NULL CHECK (total_amount >= 0),
    travel_distance_km    NUMERIC(8, 2) CHECK (travel_distance_km >= 0),
    combo_code            VARCHAR(40),                  -- code of the rule in system_settings 'combo.rules'
    line_items            JSONB NOT NULL DEFAULT '[]'::jsonb,
    valid_until           TIMESTAMPTZ,
    sent_at               TIMESTAMPTZ,
    decided_by            UUID REFERENCES app_users(id),
    decided_at            TIMESTAMPTZ,
    decline_reason        TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_quotes_order_revision UNIQUE (order_id, revision_no),
    CONSTRAINT uk_quotes_id_order UNIQUE (id, order_id),
    CONSTRAINT ck_quotes_total CHECK (
        total_amount = service_amount + addon_amount + travel_fee_amount + surcharge_amount - combo_discount_amount),
    CONSTRAINT ck_quotes_combo CHECK (combo_discount_amount = 0 OR combo_code IS NOT NULL),
    CONSTRAINT ck_quotes_items CHECK (jsonb_typeof(line_items) = 'array')
);
CREATE UNIQUE INDEX uk_quotes_one_sent ON quotes(order_id) WHERE status = 'SENT';
CREATE UNIQUE INDEX uk_quotes_one_approved ON quotes(order_id) WHERE status = 'APPROVED';

ALTER TABLE service_orders
    ADD CONSTRAINT fk_service_orders_approved_quote FOREIGN KEY (approved_quote_id, id) REFERENCES quotes(id, order_id);

-- Concrete drone + pilot allocated to a task (business partner assigns; individual = himself).
-- EXCLUDE prevents double-booking the same drone or pilot in overlapping time windows.
CREATE TABLE task_assignments (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_task_id    UUID NOT NULL REFERENCES order_tasks(id),
    drone_id         UUID NOT NULL REFERENCES drones(id),
    pilot_user_id    UUID NOT NULL REFERENCES app_users(id),
    assigned_by      UUID NOT NULL REFERENCES app_users(id),
    planned_start_at TIMESTAMPTZ NOT NULL,
    planned_end_at   TIMESTAMPTZ NOT NULL,
    status           VARCHAR(12) NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED', 'CONFIRMED', 'COMPLETED', 'RELEASED', 'CANCELLED')),
    note             TEXT,
    assigned_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    released_at      TIMESTAMPTZ,
    CONSTRAINT ck_task_assignments_window CHECK (planned_end_at > planned_start_at),
    CONSTRAINT ex_task_assignments_drone_busy EXCLUDE USING gist (
        drone_id WITH =, tstzrange(planned_start_at, planned_end_at, '[)') WITH &&)
        WHERE (status IN ('ASSIGNED', 'CONFIRMED')),
    CONSTRAINT ex_task_assignments_pilot_busy EXCLUDE USING gist (
        pilot_user_id WITH =, tstzrange(planned_start_at, planned_end_at, '[)') WITH &&)
        WHERE (status IN ('ASSIGNED', 'CONFIRMED'))
);
CREATE UNIQUE INDEX uk_task_assignments_active_drone ON task_assignments(order_task_id, drone_id)
    WHERE status IN ('ASSIGNED', 'CONFIRMED');
CREATE INDEX idx_task_assignments_task ON task_assignments(order_task_id);
CREATE INDEX idx_task_assignments_pilot_schedule ON task_assignments(pilot_user_id, planned_start_at);


-- =====================================================================================================
-- PHÂN HỆ 6. HỢP ĐỒNG ĐIỆN TỬ, ESCROW & VÍ                                              (5 tables)
-- =====================================================================================================
-- The contract text is rendered from a template kept in the backend (classpath resource, version in template_version);
-- content_snapshot + content_hash are the immutable legal record. Two fixed parties => signature columns, not a table.
CREATE TABLE contracts (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_no             VARCHAR(30) NOT NULL UNIQUE,
    order_id                UUID NOT NULL,
    quote_id                UUID NOT NULL,
    template_version        VARCHAR(20) NOT NULL,
    farmer_id               UUID NOT NULL REFERENCES app_users(id),
    partner_id              UUID NOT NULL REFERENCES partner_profiles(user_id),
    content_snapshot        TEXT NOT NULL,                        -- rendered, immutable legal text
    content_hash            CHAR(64) NOT NULL,                    -- SHA-256 of content_snapshot
    total_amount            NUMERIC(14, 0) NOT NULL CHECK (total_amount >= 0),
    document_url            TEXT,                                 -- PDF
    signature_method        VARCHAR(10) NOT NULL DEFAULT 'CLICKWRAP' CHECK (signature_method IN ('OTP', 'CLICKWRAP', 'DRAWN')),
    status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING_SIGNATURES' CHECK (status IN (
                                'PENDING_SIGNATURES', 'PARTIALLY_SIGNED', 'SIGNED', 'VOIDED', 'EXPIRED')),
    farmer_signed_at        TIMESTAMPTZ,
    farmer_sign_ip          VARCHAR(45),
    farmer_sign_user_agent  VARCHAR(255),
    partner_signed_by       UUID REFERENCES app_users(id),
    partner_signed_at       TIMESTAMPTZ,
    partner_sign_ip         VARCHAR(45),
    partner_sign_user_agent VARCHAR(255),
    expires_at              TIMESTAMPTZ,
    signed_at               TIMESTAMPTZ,                          -- when the LAST party signed
    voided_at               TIMESTAMPTZ,
    void_reason             TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_contracts_id_order UNIQUE (id, order_id),
    CONSTRAINT fk_contracts_quote_order FOREIGN KEY (quote_id, order_id) REFERENCES quotes(id, order_id),
    CONSTRAINT ck_contracts_signed CHECK (
        status <> 'SIGNED' OR (farmer_signed_at IS NOT NULL AND partner_signed_at IS NOT NULL AND signed_at IS NOT NULL))
);
CREATE UNIQUE INDEX uk_contracts_one_active_per_order ON contracts(order_id) WHERE status NOT IN ('VOIDED', 'EXPIRED');

-- One escrow per order = pay-in (gateway) + commission split + settlement.
--   HELD -> RELEASED | REFUNDED | PARTIALLY_REFUNDED ; DISPUTED freezes it.
-- A failed / expired pay-in simply gets a new provider_transaction_id on the same row (attempt history -> audit_logs).
-- Refunds go back through the gateway; its reference is stored in refund_reference.
CREATE TABLE escrow_holds (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL UNIQUE REFERENCES service_orders(id),
    contract_id             UUID NOT NULL REFERENCES contracts(id),
    payer_id                UUID NOT NULL REFERENCES app_users(id),
    partner_id              UUID NOT NULL REFERENCES partner_profiles(user_id),
    total_amount            NUMERIC(14, 0) NOT NULL CHECK (total_amount > 0),
    -- pay-in
    payment_method          VARCHAR(15) CHECK (payment_method IN ('GATEWAY', 'BANK_TRANSFER', 'E_WALLET')),
    payment_provider        VARCHAR(20),                          -- VNPAY, MOMO, PAYOS, SANDBOX
    provider_transaction_id VARCHAR(100),
    payment_idempotency_key VARCHAR(80) UNIQUE,
    payment_failure_reason  TEXT,
    raw_callback            JSONB,
    paid_at                 TIMESTAMPTZ,
    -- settlement
    commission_rate         NUMERIC(5, 4) NOT NULL CHECK (commission_rate >= 0 AND commission_rate <= 1),   -- snapshot at hold time
    commission_amount       NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
    partner_payout_amount   NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (partner_payout_amount >= 0),
    refunded_amount         NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
    refund_reference        VARCHAR(100),
    status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING_DEPOSIT' CHECK (status IN (
                                'PENDING_DEPOSIT', 'HELD', 'DISPUTED', 'RELEASED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED')),
    held_at                 TIMESTAMPTZ,
    auto_release_at         TIMESTAMPTZ,                          -- tự giải ngân nếu farmer không nghiệm thu
    released_at             TIMESTAMPTZ,
    refunded_at             TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    version                 BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT fk_escrow_holds_contract_order FOREIGN KEY (contract_id, order_id) REFERENCES contracts(id, order_id),
    CONSTRAINT ck_escrow_not_over_distributed CHECK (
        commission_amount + partner_payout_amount + refunded_amount <= total_amount),
    CONSTRAINT ck_escrow_settled_balanced CHECK (
        status NOT IN ('RELEASED', 'PARTIALLY_REFUNDED', 'REFUNDED')
        OR commission_amount + partner_payout_amount + refunded_amount = total_amount),
    CONSTRAINT ck_escrow_held_has_payment CHECK (
        status IN ('PENDING_DEPOSIT', 'CANCELLED') OR (paid_at IS NOT NULL AND held_at IS NOT NULL))
);
CREATE UNIQUE INDEX uk_escrow_holds_provider_txn ON escrow_holds(payment_provider, provider_transaction_id)
    WHERE provider_transaction_id IS NOT NULL;
CREATE INDEX idx_escrow_holds_status ON escrow_holds(status, created_at);
CREATE INDEX idx_escrow_holds_auto_release ON escrow_holds(auto_release_at) WHERE status = 'HELD';
CREATE INDEX idx_escrow_holds_partner ON escrow_holds(partner_id, status);

-- Complaints & disputes (Admin decides refund / release / split).
-- messages = [{"sender_id":"..","sender_party":"FARMER|PARTNER|ADMIN","message":"..","attachment_url":null,"created_at":".."}]
CREATE TABLE disputes (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_code            VARCHAR(20) NOT NULL UNIQUE,
    order_id                UUID NOT NULL REFERENCES service_orders(id),
    escrow_hold_id          UUID REFERENCES escrow_holds(id),
    raised_by               UUID NOT NULL REFERENCES app_users(id),
    raised_by_party         VARCHAR(10) NOT NULL CHECK (raised_by_party IN ('FARMER', 'PARTNER')),
    reason_code             VARCHAR(25) NOT NULL CHECK (reason_code IN (
                                'POOR_QUALITY', 'INCOMPLETE_COVERAGE', 'CROP_DAMAGE', 'NO_SHOW', 'LATE_ARRIVAL',
                                'WRONG_MATERIAL', 'PAYMENT_ISSUE', 'OTHER')),
    description             TEXT NOT NULL,
    claimed_refund_amount   NUMERIC(14, 0) CHECK (claimed_refund_amount >= 0),
    messages                JSONB NOT NULL DEFAULT '[]'::jsonb,
    status                  VARCHAR(15) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED', 'WITHDRAWN')),
    assigned_admin_id       UUID REFERENCES app_users(id),
    resolution_type         VARCHAR(15) CHECK (resolution_type IN ('FULL_RELEASE', 'FULL_REFUND', 'PARTIAL_SPLIT')),
    resolved_refund_amount  NUMERIC(14, 0) CHECK (resolved_refund_amount >= 0),
    resolved_release_amount NUMERIC(14, 0) CHECK (resolved_release_amount >= 0),
    resolution_note         TEXT,
    resolved_by             UUID REFERENCES app_users(id),
    resolved_at             TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_disputes_messages CHECK (jsonb_typeof(messages) = 'array'),
    CONSTRAINT ck_disputes_resolved CHECK (
        status <> 'RESOLVED' OR (resolution_type IS NOT NULL AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL))
);
CREATE UNIQUE INDEX uk_disputes_one_open_per_order ON disputes(order_id) WHERE status IN ('OPEN', 'UNDER_REVIEW');
CREATE INDEX idx_disputes_queue ON disputes(status, created_at) WHERE status IN ('OPEN', 'UNDER_REVIEW');

CREATE TABLE withdrawal_requests (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id       UUID NOT NULL REFERENCES partner_profiles(user_id),
    amount           NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    fee_amount       NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
    net_amount       NUMERIC(14, 0) NOT NULL,
    bank_snapshot    JSONB NOT NULL,                       -- {"bank_code","bank_name","account_number","account_holder"} at request time
    status           VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'PAID', 'FAILED', 'CANCELLED')),
    requested_by     UUID NOT NULL REFERENCES app_users(id),
    reviewed_by      UUID REFERENCES app_users(id),
    reviewed_at      TIMESTAMPTZ,
    reject_reason    TEXT,
    payout_reference VARCHAR(100),
    paid_at          TIMESTAMPTZ,
    idempotency_key  VARCHAR(80) NOT NULL UNIQUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_withdrawal_net CHECK (net_amount = amount - fee_amount AND net_amount > 0),
    CONSTRAINT ck_withdrawal_paid CHECK (status <> 'PAID' OR paid_at IS NOT NULL)
);
CREATE INDEX idx_withdrawal_requests_queue ON withdrawal_requests(status, created_at) WHERE status IN ('PENDING', 'APPROVED');
CREATE INDEX idx_withdrawal_requests_partner ON withdrawal_requests(partner_id, created_at DESC);

-- Wallet ledger (biến động số dư). balance_after makes every row self-verifying.
CREATE TABLE wallet_transactions (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id            UUID NOT NULL REFERENCES partner_profiles(user_id),
    txn_type              VARCHAR(25) NOT NULL CHECK (txn_type IN (
                              'ESCROW_RELEASE', 'WITHDRAWAL', 'WITHDRAWAL_REVERSAL', 'ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT', 'PENALTY')),
    direction             VARCHAR(6) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT')),
    amount                NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    balance_before        NUMERIC(14, 0) NOT NULL CHECK (balance_before >= 0),
    balance_after         NUMERIC(14, 0) NOT NULL CHECK (balance_after >= 0),
    escrow_hold_id        UUID REFERENCES escrow_holds(id),
    withdrawal_request_id UUID REFERENCES withdrawal_requests(id),
    description           VARCHAR(255),
    created_by            UUID REFERENCES app_users(id),
    idempotency_key       VARCHAR(80) NOT NULL UNIQUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_wallet_txn_direction CHECK (
        (direction = 'CREDIT' AND txn_type IN ('ESCROW_RELEASE', 'WITHDRAWAL_REVERSAL', 'ADJUSTMENT_CREDIT'))
     OR (direction = 'DEBIT'  AND txn_type IN ('WITHDRAWAL', 'ADJUSTMENT_DEBIT', 'PENALTY'))),
    CONSTRAINT ck_wallet_txn_balance CHECK (
        balance_after = CASE WHEN direction = 'CREDIT' THEN balance_before + amount ELSE balance_before - amount END),
    CONSTRAINT ck_wallet_txn_refs CHECK (
        (txn_type <> 'ESCROW_RELEASE' OR escrow_hold_id IS NOT NULL)
        AND (txn_type NOT IN ('WITHDRAWAL', 'WITHDRAWAL_REVERSAL') OR withdrawal_request_id IS NOT NULL))
);
CREATE INDEX idx_wallet_transactions_partner ON wallet_transactions(partner_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX uk_wallet_transactions_escrow ON wallet_transactions(escrow_hold_id) WHERE txn_type = 'ESCROW_RELEASE';


-- =====================================================================================================
-- PHÂN HỆ 7. THỰC THI HIỆN TRƯỜNG, MÔ PHỎNG BAY & ĐÁNH GIÁ                               (3 tables)
-- =====================================================================================================
-- Everything the pilot records at the field. evidence_type CHECK_IN / CHECK_OUT = GPS check-in: lat/lng required,
-- distance_to_field_m + is_within_geofence are computed by trigger from fields.boundary (0 = inside the polygon);
-- photo (storage_key) is optional for those two types and mandatory for all others.
CREATE TABLE execution_evidences (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_task_id       UUID NOT NULL REFERENCES order_tasks(id),
    uploaded_by         UUID NOT NULL REFERENCES app_users(id),
    drone_id            UUID REFERENCES drones(id),
    evidence_type       VARCHAR(20) NOT NULL CHECK (evidence_type IN (
                            'CHECK_IN', 'CHECK_OUT', 'BEFORE_PHOTO', 'AFTER_PHOTO', 'VIDEO', 'MATERIAL_PHOTO',
                            'FLIGHT_LOG_FILE', 'NDVI_MAP', 'OTHER')),
    storage_key         TEXT,
    mime_type           VARCHAR(80),
    file_size_bytes     BIGINT CHECK (file_size_bytes > 0),
    sha256              CHAR(64),
    lat                 DOUBLE PRECISION CHECK (lat BETWEEN -90 AND 90),
    lng                 DOUBLE PRECISION CHECK (lng BETWEEN -180 AND 180),
    location            GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(lat, lng)) STORED,
    gps_accuracy_m      NUMERIC(7, 2) CHECK (gps_accuracy_m >= 0),
    distance_to_field_m NUMERIC(10, 2),                    -- trigger (CHECK_IN / CHECK_OUT only)
    is_within_geofence  BOOLEAN,                           -- trigger (CHECK_IN / CHECK_OUT only)
    captured_at         TIMESTAMPTZ NOT NULL,
    description         VARCHAR(255),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_evidence_file CHECK (
        evidence_type IN ('CHECK_IN', 'CHECK_OUT') OR (storage_key IS NOT NULL AND mime_type IS NOT NULL)),
    CONSTRAINT ck_evidence_gps CHECK (
        evidence_type NOT IN ('CHECK_IN', 'CHECK_OUT') OR (lat IS NOT NULL AND lng IS NOT NULL))
);
CREATE INDEX idx_execution_evidences_task ON execution_evidences(order_task_id, evidence_type, captured_at);
CREATE INDEX idx_execution_evidences_location ON execution_evidences USING gist (location);

-- One row = one flight plan (source SIMULATOR) or one executed sortie (source DRONE_LOG / MANUAL).
--   Plan  : zig-zag (boustrophedon) path generated from the field polygon + parameters; waypoints in JSONB:
--           [{"seq":0,"lat":10.1,"lng":105.2,"alt":3.5,"speed":5,"heading":90,"pass_no":1,
--             "action":"TAKEOFF|WAYPOINT|SPRAY_ON|SPRAY_OFF|TURN|REFILL|RTL|LAND","hold_s":0}]
--   Actual: flown path + covered area; covered_area_m2 / coverage_pct are computed by trigger (∩ field boundary).
--   order_task_id NULL = free simulation on a field.
CREATE TABLE flight_missions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id                UUID NOT NULL REFERENCES fields(id),
    order_task_id           UUID REFERENCES order_tasks(id),
    drone_id                UUID REFERENCES drones(id),
    created_by              UUID NOT NULL REFERENCES app_users(id),
    source                  VARCHAR(12) NOT NULL DEFAULT 'SIMULATOR' CHECK (source IN ('SIMULATOR', 'DRONE_LOG', 'MANUAL')),
    sortie_no               SMALLINT NOT NULL DEFAULT 1 CHECK (sortie_no > 0),
    pattern                 VARCHAR(10) NOT NULL DEFAULT 'ZIGZAG' CHECK (pattern IN ('ZIGZAG', 'PERIMETER', 'SPIRAL')),
    status                  VARCHAR(10) NOT NULL DEFAULT 'GENERATED' CHECK (status IN ('DRAFT', 'GENERATED', 'APPROVED', 'SIMULATED', 'EXECUTED', 'ARCHIVED')),
    -- plan parameters (mandatory for SIMULATOR rows)
    altitude_m              NUMERIC(5, 2) CHECK (altitude_m > 0 AND altitude_m <= 120),
    speed_ms                NUMERIC(5, 2) CHECK (speed_ms > 0 AND speed_ms <= 20),
    swath_width_m           NUMERIC(5, 2) CHECK (swath_width_m > 0),
    line_spacing_m          NUMERIC(5, 2) CHECK (line_spacing_m > 0),
    heading_deg             NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (heading_deg >= 0 AND heading_deg < 360),
    edge_buffer_m           NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (edge_buffer_m >= 0),
    application_rate        NUMERIC(8, 2) CHECK (application_rate > 0),                -- L/ha hoặc kg/ha
    application_rate_unit   VARCHAR(10) CHECK (application_rate_unit IN ('L_PER_HA', 'KG_PER_HA')),
    tank_capacity_snapshot  NUMERIC(6, 1) CHECK (tank_capacity_snapshot > 0),
    battery_endurance_min   SMALLINT CHECK (battery_endurance_min > 0),
    -- plan outputs
    planned_path_geojson    JSONB,                                                     -- LineString
    planned_path            GEOMETRY(LineString, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(planned_path_geojson)) STORED,
    waypoints               JSONB NOT NULL DEFAULT '[]'::jsonb,
    planned_distance_m      NUMERIC(12, 2) CHECK (planned_distance_m >= 0),
    estimated_duration_s    INT CHECK (estimated_duration_s >= 0),
    pass_count              INT CHECK (pass_count >= 0),
    estimated_refill_count  SMALLINT CHECK (estimated_refill_count >= 0),
    estimated_battery_swaps SMALLINT CHECK (estimated_battery_swaps >= 0),
    planned_coverage_m2     NUMERIC(14, 2) CHECK (planned_coverage_m2 >= 0),
    generator_version       VARCHAR(20),
    generated_at            TIMESTAMPTZ,
    -- actual / simulated execution result
    started_at              TIMESTAMPTZ,
    ended_at                TIMESTAMPTZ,
    flown_path_geojson      JSONB,
    flown_path              GEOMETRY(LineString, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(flown_path_geojson)) STORED,
    covered_area_geojson    JSONB,                                                     -- Polygon / MultiPolygon
    covered_area            GEOMETRY(MultiPolygon, 4326) GENERATED ALWAYS AS (fn_geojson_to_multipolygon(covered_area_geojson)) STORED,
    covered_area_m2         NUMERIC(14, 2) CHECK (covered_area_m2 >= 0),               -- trigger
    coverage_pct            NUMERIC(5, 2) CHECK (coverage_pct BETWEEN 0 AND 100),      -- trigger
    flown_distance_m        NUMERIC(12, 2) CHECK (flown_distance_m >= 0),
    avg_altitude_m          NUMERIC(5, 2),
    avg_speed_ms            NUMERIC(5, 2),
    sprayed_volume_l        NUMERIC(10, 2) CHECK (sprayed_volume_l >= 0),
    spread_weight_kg        NUMERIC(10, 2) CHECK (spread_weight_kg >= 0),
    battery_used_pct        SMALLINT CHECK (battery_used_pct BETWEEN 0 AND 100),
    raw_log_storage_key     TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_flight_missions_rate CHECK ((application_rate IS NULL) = (application_rate_unit IS NULL)),
    CONSTRAINT ck_flight_missions_plan_params CHECK (
        source <> 'SIMULATOR'
        OR (altitude_m IS NOT NULL AND speed_ms IS NOT NULL AND swath_width_m IS NOT NULL AND line_spacing_m IS NOT NULL)),
    CONSTRAINT ck_flight_missions_time CHECK (ended_at IS NULL OR started_at IS NULL OR ended_at >= started_at),
    CONSTRAINT ck_flight_missions_waypoints CHECK (jsonb_typeof(waypoints) = 'array')
);
CREATE UNIQUE INDEX uk_flight_missions_sortie ON flight_missions(order_task_id, source, sortie_no)
    WHERE order_task_id IS NOT NULL AND source IN ('DRONE_LOG', 'MANUAL');
CREATE INDEX idx_flight_missions_task ON flight_missions(order_task_id, started_at) WHERE order_task_id IS NOT NULL;
CREATE INDEX idx_flight_missions_field ON flight_missions(field_id, created_at DESC);
CREATE INDEX idx_flight_missions_path ON flight_missions USING gist (planned_path);
CREATE INDEX idx_flight_missions_area ON flight_missions USING gist (covered_area);

CREATE TABLE reviews (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID NOT NULL UNIQUE REFERENCES service_orders(id),
    farmer_id            UUID NOT NULL REFERENCES app_users(id),
    partner_id           UUID NOT NULL REFERENCES partner_profiles(user_id),
    pilot_user_id        UUID REFERENCES app_users(id),
    rating               SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    punctuality_rating   SMALLINT CHECK (punctuality_rating BETWEEN 1 AND 5),
    quality_rating       SMALLINT CHECK (quality_rating BETWEEN 1 AND 5),
    communication_rating SMALLINT CHECK (communication_rating BETWEEN 1 AND 5),
    comment              TEXT,
    partner_reply        TEXT,
    replied_at           TIMESTAMPTZ,
    is_hidden            BOOLEAN NOT NULL DEFAULT FALSE,
    hidden_by            UUID REFERENCES app_users(id),
    hidden_reason        TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reviews_partner ON reviews(partner_id, created_at DESC) WHERE NOT is_hidden;


-- =====================================================================================================
-- TRIGGERS / BUSINESS INVARIANTS THAT CHECK CONSTRAINTS CANNOT EXPRESS
-- =====================================================================================================

-- (a) Pilot sub-accounts may only hang under a BUSINESS partner
CREATE OR REPLACE FUNCTION fn_enforce_pilot_partner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.partner_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM partner_profiles WHERE user_id = NEW.partner_id AND partner_type = 'BUSINESS') THEN
        RAISE EXCEPTION 'Pilot sub-accounts can only belong to a BUSINESS partner' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_app_users_pilot_partner
    BEFORE INSERT OR UPDATE OF partner_id, role ON app_users
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_pilot_partner();

-- (b) Drone + pilot must belong to the order's partner; drone must carry the module the service needs;
--     pilot must hold a valid approved UAV license.
--     Pilot = sub-account (role PILOT) of that partner, or the owner of an INDIVIDUAL partner.
CREATE OR REPLACE FUNCTION fn_enforce_task_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_order_partner UUID;
    v_group_code    VARCHAR(40);
    v_drone_partner UUID;
    v_pilot_ok      BOOLEAN;
BEGIN
    SELECT o.partner_id, g.code
      INTO v_order_partner, v_group_code
      FROM order_tasks t
      JOIN service_orders o ON o.id = t.order_id
      JOIN services s       ON s.id = t.service_id
      LEFT JOIN hardware_groups g ON g.id = s.hardware_group_id
     WHERE t.id = NEW.order_task_id;

    IF v_order_partner IS NULL THEN
        RAISE EXCEPTION 'Order has no matched partner yet' USING ERRCODE = 'check_violation';
    END IF;
    IF v_group_code IS NULL THEN
        RAISE EXCEPTION 'Task service has no hardware group (must be a MAIN service)' USING ERRCODE = 'check_violation';
    END IF;

    SELECT d.partner_id INTO v_drone_partner
      FROM drones d
     WHERE d.id = NEW.drone_id
       AND d.status = 'ACTIVE' AND d.review_status = 'APPROVED' AND d.deleted_at IS NULL
       AND d.modules @> jsonb_build_array(jsonb_build_object('hardware_group_code', v_group_code, 'status', 'ACTIVE'));
    IF v_drone_partner IS DISTINCT FROM v_order_partner THEN
        RAISE EXCEPTION 'Drone % is not an active approved drone of the order partner with a % module', NEW.drone_id, v_group_code
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM app_users u
          LEFT JOIN partner_profiles p ON p.user_id = u.id
         WHERE u.id = NEW.pilot_user_id AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
           AND ((u.role = 'PILOT'   AND u.partner_id = v_order_partner)
             OR (u.role = 'PARTNER' AND u.id = v_order_partner AND p.partner_type = 'INDIVIDUAL'))
    ) INTO v_pilot_ok;
    IF NOT v_pilot_ok THEN
        RAISE EXCEPTION 'Pilot % is not an active pilot of the order partner', NEW.pilot_user_id USING ERRCODE = 'check_violation';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM partner_documents c
         WHERE c.pilot_user_id = NEW.pilot_user_id AND c.document_type = 'UAV_PILOT_LICENSE'
           AND c.review_status = 'APPROVED' AND c.deleted_at IS NULL
           AND (c.expiry_date IS NULL OR c.expiry_date >= CURRENT_DATE)) THEN
        RAISE EXCEPTION 'Pilot % has no valid approved UAV license', NEW.pilot_user_id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_task_assignments_rules
    BEFORE INSERT OR UPDATE OF order_task_id, drone_id, pilot_user_id ON task_assignments
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_task_assignment();

-- (c) GPS check-in geofence: distance from point to field polygon (0 when inside)
CREATE OR REPLACE FUNCTION fn_evidence_geofence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_boundary  geometry;
    v_tolerance NUMERIC;
BEGIN
    IF NEW.evidence_type NOT IN ('CHECK_IN', 'CHECK_OUT') THEN
        NEW.distance_to_field_m := NULL;
        NEW.is_within_geofence  := NULL;
        RETURN NEW;
    END IF;

    SELECT f.boundary INTO v_boundary
      FROM order_tasks t JOIN fields f ON f.id = t.field_id
     WHERE t.id = NEW.order_task_id;

    SELECT value_text::NUMERIC INTO v_tolerance FROM system_settings WHERE key = 'checkin.geofence_tolerance_m';
    v_tolerance := COALESCE(v_tolerance, 200);

    NEW.distance_to_field_m := ROUND(ST_Distance(fn_geog_point(NEW.lat, NEW.lng), v_boundary::geography)::NUMERIC, 2);
    NEW.is_within_geofence  := NEW.distance_to_field_m <= v_tolerance;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_execution_evidences_geofence
    BEFORE INSERT OR UPDATE OF lat, lng, order_task_id, evidence_type ON execution_evidences
    FOR EACH ROW EXECUTE FUNCTION fn_evidence_geofence();

-- (d) Coverage: covered area clipped to the field boundary, % of field area
CREATE OR REPLACE FUNCTION fn_flight_coverage_compute() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_boundary geometry;
    v_area     NUMERIC;
BEGIN
    IF NEW.covered_area_geojson IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT f.boundary, f.area_m2 INTO v_boundary, v_area FROM fields f WHERE f.id = NEW.field_id;

    NEW.covered_area_m2 := ROUND(ST_Area(ST_Intersection(fn_geojson_to_geom(NEW.covered_area_geojson), v_boundary)::geography)::NUMERIC, 2);
    NEW.coverage_pct    := LEAST(100, ROUND(NEW.covered_area_m2 / NULLIF(v_area, 0) * 100, 2));
    RETURN NEW;
END $$;

CREATE TRIGGER trg_flight_missions_coverage
    BEFORE INSERT OR UPDATE OF covered_area_geojson, field_id ON flight_missions
    FOR EACH ROW EXECUTE FUNCTION fn_flight_coverage_compute();

-- (e) Keep partner rating aggregates in sync (used by matching ORDER BY)
CREATE OR REPLACE FUNCTION fn_refresh_partner_rating() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_partner UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_partner := OLD.partner_id;
    ELSE
        v_partner := NEW.partner_id;
    END IF;

    UPDATE partner_profiles p
       SET rating_avg   = COALESCE(s.avg_rating, 0),
           rating_count = s.cnt
      FROM (SELECT ROUND(AVG(rating)::NUMERIC, 2) AS avg_rating, COUNT(*) AS cnt
              FROM reviews WHERE partner_id = v_partner AND NOT is_hidden) s
     WHERE p.user_id = v_partner;
    RETURN NULL;
END $$;

CREATE TRIGGER trg_reviews_partner_rating
    AFTER INSERT OR DELETE OR UPDATE OF rating, is_hidden ON reviews
    FOR EACH ROW EXECUTE FUNCTION fn_refresh_partner_rating();

-- (f) updated_at auto-maintenance for every table that has the column
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT c.table_name
          FROM information_schema.columns c
          JOIN information_schema.tables t
            ON t.table_schema = c.table_schema AND t.table_name = c.table_name
         WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND t.table_type = 'BASE TABLE'
    LOOP
        EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at()',
                       r.table_name, r.table_name);
    END LOOP;
END $$;


-- =====================================================================================================
-- SEED DATA REQUIRED BY TRIGGERS / SCHEDULERS / THE CATALOGUE  (values are placeholders — tune in Admin)
-- =====================================================================================================
INSERT INTO hardware_groups (code, name, sort_order) VALUES
    ('SPRAYING',  'Phun thuốc / phun xịt',     1),
    ('SPREADING', 'Rải phân / gieo sạ',        2),
    ('SURVEYING', 'Khảo sát / bản đồ NDVI',    3);

INSERT INTO system_settings (key, value_text, value_type, description) VALUES
    ('checkin.geofence_tolerance_m',    '200',    'NUMBER', 'Max distance (m) from field boundary to accept GPS check-in'),
    ('escrow.auto_release_hours',       '72',     'NUMBER', 'Auto-release escrow if farmer does not accept / dispute'),
    ('order.acceptance_window_hours',   '48',     'NUMBER', 'Hours farmer has to accept completed work'),
    ('quote.validity_hours',            '24',     'NUMBER', 'Default validity of a SENT quote'),
    ('contract.signature_window_hours', '24',     'NUMBER', 'Hours both parties have to sign the contract'),
    ('commission.default_rate',         '0.1000', 'NUMBER', 'Platform commission rate [0..1]; partner_profiles.commission_rate_override wins when set'),
    ('travel_fee.config',
     '{"base_fee":0,"per_km_amount":10000,"free_km":10,"max_fee":500000}', 'JSON',
     'Travel surcharge = base_fee + per_km_amount * max(0, km - free_km), capped by max_fee (VND)'),
    ('matching.weights',
     '{"distance":0.6,"rating":0.4}', 'JSON',
     'Score weights (must sum to 1) used to rank candidate partners inside a round'),
    ('matching.rounds',
     '[{"round_no":1,"radius_km":10,"offer_timeout_seconds":300,"max_offers":3,"include_lower_priority":false},
       {"round_no":2,"radius_km":25,"offer_timeout_seconds":300,"max_offers":5,"include_lower_priority":false},
       {"round_no":3,"radius_km":50,"offer_timeout_seconds":600,"max_offers":5,"include_lower_priority":true,"is_final":true}]', 'JSON',
     'Matching rounds: radius widens per round, offers time out; after the final round the order becomes NO_PARTNER_FOUND'),
    ('combo.rules',
     '[]', 'JSON',
     'Combo discounts, max 1 per order, highest priority first. Item: code, name, min_task_count, required_service_codes[], discount_type PERCENT|FIXED, discount_value, max_discount_amount, priority, is_active, effective_from/to');


-- =====================================================================================================
-- SECURITY (Supabase): block the public Data API (anon / authenticated keys) from touching any table.
-- All access goes through Spring Boot, connected as `postgres` (BYPASSRLS). Add this loop to every new migration
-- that creates tables, or keep tables in a schema that is not exposed by the Data API.
-- =====================================================================================================
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT tablename FROM pg_tables
         WHERE schemaname = 'public' AND tablename NOT IN ('spatial_ref_sys', 'flyway_schema_history')
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    END LOOP;
END $$;


-- =====================================================================================================
-- REFERENCE: Partner matching query served by the indexes above
--   :order_id, :service_ids (uuid[]), :group_codes (text[]), :round_radius_km, :max_offers
--   Left to Java (cheap, after this query): partner schedule.weekly / schedule.time_off vs the order window,
--   overlapping task_assignments, scoring with matching.weights, excluding partners already in matching_offers.
-- -----------------------------------------------------------------------------------------------------
-- WITH o AS (SELECT service_location FROM service_orders WHERE id = :order_id)
-- SELECT p.user_id,
--        ST_Distance(p.base_location, o.service_location) / 1000 AS distance_km,
--        p.rating_avg
--   FROM partner_profiles p, o
--  WHERE p.verification_status = 'APPROVED' AND p.operational_status <> 'SUSPENDED' AND p.deleted_at IS NULL
--    AND ST_DWithin(p.base_location, o.service_location, :round_radius_km * 1000)          -- GiST (round bound)
--    AND ST_DWithin(p.base_location, o.service_location, p.service_radius_km * 1000)       -- partner's own radius
--    AND NOT EXISTS (SELECT 1 FROM unnest(:service_ids) sid                                -- prices every service
--                     WHERE NOT EXISTS (SELECT 1 FROM partner_price_lists pl
--                                        WHERE pl.partner_id = p.user_id AND pl.service_id = sid AND pl.is_active
--                                          AND now() >= pl.effective_from AND (pl.effective_to IS NULL OR now() < pl.effective_to)))
--    AND NOT EXISTS (SELECT 1 FROM unnest(:group_codes) gc                                 -- owns required hardware
--                     WHERE NOT EXISTS (SELECT 1 FROM drones d
--                                        WHERE d.partner_id = p.user_id AND d.status = 'ACTIVE' AND d.review_status = 'APPROVED'
--                                          AND d.deleted_at IS NULL
--                                          AND d.modules @> jsonb_build_array(
--                                                jsonb_build_object('hardware_group_code', gc, 'status', 'ACTIVE'))))
--  ORDER BY (p.operational_status = 'LOWER_PRIORITY'), distance_km, p.rating_avg DESC
--  LIMIT :max_offers;
-- =====================================================================================================
