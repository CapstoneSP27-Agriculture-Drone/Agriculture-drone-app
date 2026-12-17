-- =====================================================================================================
-- AgriDrone Marketplace — Initial schema (Flyway V1__init_schema.sql)
-- Platform for providing drone services in smart agriculture
--
-- DBMS        : PostgreSQL 16 + PostGIS 3.4 (+ btree_gist)
-- Primary key : UUID (DEFAULT gen_random_uuid(); app may still generate UUID v7 itself)
-- Conventions (inherited from Fix&Go ERD v4.1):
--   * snake_case, plural table names; uk_/ck_/ex_/idx_/fk_ prefixes for constraints & indexes
--   * enum-like columns = VARCHAR + CHECK (maps 1-1 to JPA @Enumerated(STRING), easy to evolve)
--   * money = NUMERIC(14,0) VND; rates = NUMERIC(5,4) in [0,1]
--   * audit: created_at / updated_at (auto trigger) / deleted_at (soft delete for master data), version (optimistic lock)
--   * no password columns: login via OTP / OAuth identities (RB-01)
--   * fees, commission, matching policy live in DB with non-overlapping effective ranges (RB-23/RB-25)
--   * GIS input = lat/lng or GeoJSON written by the app; PostGIS columns are GENERATED from them,
--     so JPA never needs Hibernate-Spatial for writes (map generated columns insertable=false, updatable=false)
-- =====================================================================================================

CREATE EXTENSION IF NOT EXISTS postgis    WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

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
-- PHÂN HỆ 1. NGƯỜI DÙNG & PHÂN QUYỀN
--   Roles: FARMER | PARTNER (owner of an INDIVIDUAL or BUSINESS partner) | PILOT (sub-account of BUSINESS) | ADMIN
-- =====================================================================================================
CREATE TABLE administrative_areas (
    code        VARCHAR(10) PRIMARY KEY,                  -- mã đơn vị hành chính (tỉnh/huyện/xã)
    name        VARCHAR(100) NOT NULL,
    level       VARCHAR(10)  NOT NULL CHECK (level IN ('PROVINCE', 'DISTRICT', 'WARD')),
    parent_code VARCHAR(10) REFERENCES administrative_areas(code),
    CONSTRAINT ck_admin_area_parent CHECK ((level = 'PROVINCE') = (parent_code IS NULL))
);
CREATE INDEX idx_administrative_areas_parent ON administrative_areas(parent_code);

CREATE TABLE app_users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name     VARCHAR(100),
    email         VARCHAR(254),
    date_of_birth DATE,
    avatar_url    TEXT,
    role          VARCHAR(20) NOT NULL CHECK (role IN ('FARMER', 'PARTNER', 'PILOT', 'ADMIN')),
    status        VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'LOCKED')),
    locked_reason TEXT,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at    TIMESTAMPTZ,
    version       BIGINT NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX uk_app_users_email ON app_users(lower(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_app_users_role_status ON app_users(role, status) WHERE deleted_at IS NULL;

-- Login identities (phone / Zalo / Google / email). Kept from Fix&Go.
CREATE TABLE user_identities (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES app_users(id),
    provider     VARCHAR(10)  NOT NULL CHECK (provider IN ('PHONE', 'ZALO', 'GOOGLE', 'EMAIL')),
    provider_uid VARCHAR(100) NOT NULL,
    verified_at  TIMESTAMPTZ,
    is_primary   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_user_identities_provider_uid UNIQUE (provider, provider_uid)
);
CREATE UNIQUE INDEX uk_user_identities_primary ON user_identities(user_id) WHERE is_primary;

CREATE TABLE otp_challenges (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target        VARCHAR(254) NOT NULL,
    purpose       VARCHAR(20)  NOT NULL CHECK (purpose IN ('LOGIN', 'DEVICE_BIND', 'PHONE_CHANGE', 'CONTRACT_SIGN', 'WITHDRAWAL')),
    code_hash     VARCHAR(64)  NOT NULL,
    attempt_count SMALLINT NOT NULL DEFAULT 0,
    max_attempts  SMALLINT NOT NULL DEFAULT 5,
    expires_at    TIMESTAMPTZ NOT NULL,
    consumed_at   TIMESTAMPTZ,
    request_ip    VARCHAR(45),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_challenges_target_created ON otp_challenges(target, created_at);
CREATE INDEX idx_otp_challenges_ip_created ON otp_challenges(request_ip, created_at);
CREATE INDEX idx_otp_challenges_open ON otp_challenges(expires_at) WHERE consumed_at IS NULL;

CREATE TABLE user_devices (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID NOT NULL REFERENCES app_users(id),
    device_fingerprint   VARCHAR(200) NOT NULL,
    platform             VARCHAR(10) NOT NULL CHECK (platform IN ('IOS', 'ANDROID', 'WEB')),
    push_token           TEXT,
    biometric_public_key TEXT,
    biometric_type       VARCHAR(20) NOT NULL DEFAULT 'NONE' CHECK (biometric_type IN ('FACE', 'FINGERPRINT', 'NONE')),
    bound_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at           TIMESTAMPTZ,
    revoked_by           UUID REFERENCES app_users(id)
);
CREATE INDEX idx_user_devices_active ON user_devices(user_id) WHERE revoked_at IS NULL;

CREATE TABLE refresh_tokens (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id     UUID NOT NULL REFERENCES user_devices(id),
    token_hash    VARCHAR(64) NOT NULL,
    replaced_by   UUID REFERENCES refresh_tokens(id),
    issued_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at    TIMESTAMPTZ NOT NULL,
    used_at       TIMESTAMPTZ,
    revoked_at    TIMESTAMPTZ,
    revoke_reason VARCHAR(50),
    CONSTRAINT uk_refresh_tokens_hash UNIQUE (token_hash)
);
CREATE INDEX idx_refresh_tokens_device ON refresh_tokens(device_id);

CREATE TABLE farmer_profiles (
    user_id                  UUID PRIMARY KEY REFERENCES app_users(id),
    area_code                VARCHAR(10) REFERENCES administrative_areas(code),
    address_text             TEXT,
    farming_experience_years SMALLINT CHECK (farming_experience_years >= 0),
    cooperative_name         VARCHAR(150),                 -- HTX / tổ hợp tác (nếu có)
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- In-app / push / SMS / Zalo notifications (replaces Fix&Go dispatch_notifications, now generic)
CREATE TABLE notifications (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES app_users(id),
    type                VARCHAR(40) NOT NULL,             -- e.g. MATCHING_OFFER, QUOTE_SENT, ESCROW_RELEASED
    title               VARCHAR(200) NOT NULL,
    body                TEXT,
    ref_type            VARCHAR(30),                      -- SERVICE_ORDER, MATCHING_OFFER, DISPUTE ...
    ref_id              UUID,
    channel             VARCHAR(10) NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'PUSH', 'SMS', 'ZALO', 'EMAIL')),
    status              VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED')),
    provider_message_id VARCHAR(100),
    error_message       TEXT,
    sent_at             TIMESTAMPTZ,
    read_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id) WHERE read_at IS NULL;

-- Scalar platform settings (geofence tolerance, escrow auto-release ...). No magic numbers in code.
CREATE TABLE system_settings (
    key         VARCHAR(80) PRIMARY KEY,
    value_text  TEXT NOT NULL,
    value_type  VARCHAR(10) NOT NULL CHECK (value_type IN ('STRING', 'NUMBER', 'BOOLEAN', 'JSON')),
    description VARCHAR(255),
    updated_by  UUID REFERENCES app_users(id),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id    UUID REFERENCES app_users(id),
    actor_type  VARCHAR(10) NOT NULL CHECK (actor_type IN ('FARMER', 'PARTNER', 'PILOT', 'ADMIN', 'SYSTEM')),
    action      VARCHAR(60) NOT NULL,                     -- PARTNER_APPROVED, COMMISSION_CHANGED, DISPUTE_RESOLVED ...
    entity_type VARCHAR(40) NOT NULL,
    entity_id   UUID,
    old_data    JSONB,
    new_data    JSONB,
    ip_address  VARCHAR(45),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);


-- =====================================================================================================
-- PHÂN HỆ 3. DANH MỤC DỊCH VỤ 3 CẤP, CÂY TRỒNG, TRI THỨC & LUẬT NÔNG HỌC
--   (đặt trước phân hệ 2 vì farms/crop_seasons tham chiếu crop_types & services)
--   Cấp 1 hardware_groups  -> Cấp 2 services (sub-service) -> Cấp 3 service_addons (M:N với services)
-- =====================================================================================================
CREATE TABLE hardware_groups (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code        VARCHAR(40)  NOT NULL UNIQUE,             -- SPRAYING | SPREADING | SURVEYING
    name        VARCHAR(100) NOT NULL,
    description TEXT,
    icon_url    TEXT,
    sort_order  INT NOT NULL DEFAULT 0,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at  TIMESTAMPTZ
);

-- Hardware module kinds a drone can carry (spray tank, spreader hopper, RGB / multispectral camera ...)
CREATE TABLE hardware_module_types (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hardware_group_id UUID NOT NULL REFERENCES hardware_groups(id),
    code              VARCHAR(40)  NOT NULL UNIQUE,       -- SPRAY_TANK_40L, SPREADER_50KG, CAM_MULTISPECTRAL
    name              VARCHAR(100) NOT NULL,
    description       TEXT,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_hardware_module_types_group UNIQUE (id, hardware_group_id)
);
CREATE INDEX idx_hardware_module_types_group ON hardware_module_types(hardware_group_id);

-- Level 2: concrete sub-services (phun thuốc trừ sâu, rải phân, gieo sạ, khảo sát NDVI ...)
CREATE TABLE services (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hardware_group_id        UUID NOT NULL REFERENCES hardware_groups(id),
    required_module_type_id  UUID,
    code                     VARCHAR(40)  NOT NULL UNIQUE,
    name                     VARCHAR(120) NOT NULL,
    description              TEXT,
    pricing_unit             VARCHAR(10) NOT NULL DEFAULT 'PER_HA' CHECK (pricing_unit IN ('PER_HA', 'PER_ORDER', 'PER_HOUR')),
    reference_price          NUMERIC(14, 0) NOT NULL CHECK (reference_price >= 0),  -- giá tham khảo, partner tự định giá
    min_area_ha              NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (min_area_ha >= 0),
    requires_material        BOOLEAN NOT NULL DEFAULT FALSE,                         -- cần vật tư (thuốc/phân/giống)
    max_wind_speed_ms        NUMERIC(4, 1) CHECK (max_wind_speed_ms > 0),            -- ngưỡng bay an toàn
    max_rain_probability_pct SMALLINT CHECK (max_rain_probability_pct BETWEEN 0 AND 100),
    is_active                BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order               INT NOT NULL DEFAULT 0,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at               TIMESTAMPTZ,
    -- required module must belong to the same hardware group
    CONSTRAINT fk_services_module_same_group FOREIGN KEY (required_module_type_id, hardware_group_id)
        REFERENCES hardware_module_types(id, hardware_group_id)
);
CREATE INDEX idx_services_group ON services(hardware_group_id) WHERE is_active AND deleted_at IS NULL;

-- Level 3: add-ons (bay đêm, xuất bản đồ NDVI, pha trộn hộ, báo cáo PDF ...)
CREATE TABLE service_addons (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code          VARCHAR(40)  NOT NULL UNIQUE,
    name          VARCHAR(120) NOT NULL,
    description   TEXT,
    pricing_type  VARCHAR(20) NOT NULL CHECK (pricing_type IN ('FIXED', 'PER_HA', 'PERCENT_OF_TASK')),
    reference_amount NUMERIC(14, 0) CHECK (reference_amount >= 0),
    reference_rate   NUMERIC(5, 4)  CHECK (reference_rate > 0 AND reference_rate <= 1),
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order    INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at    TIMESTAMPTZ,
    CONSTRAINT ck_service_addons_pricing CHECK (
        (pricing_type = 'PERCENT_OF_TASK' AND reference_rate IS NOT NULL)
        OR (pricing_type <> 'PERCENT_OF_TASK' AND reference_amount IS NOT NULL))
);

CREATE TABLE service_addon_applicability (
    service_id UUID NOT NULL REFERENCES services(id),
    addon_id   UUID NOT NULL REFERENCES service_addons(id),
    PRIMARY KEY (service_id, addon_id)
);
CREATE INDEX idx_service_addon_applicability_addon ON service_addon_applicability(addon_id);

-- Crops & growth stages (thuộc nghiệp vụ phân hệ 2 — cây trồng)
CREATE TABLE crop_types (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                  VARCHAR(40)  NOT NULL UNIQUE,   -- RICE, CORN, DURIAN, COFFEE ...
    name                  VARCHAR(100) NOT NULL,
    scientific_name       VARCHAR(150),
    category              VARCHAR(20) NOT NULL CHECK (category IN ('CEREAL', 'FRUIT_TREE', 'INDUSTRIAL', 'VEGETABLE', 'OTHER')),
    typical_duration_days INT CHECK (typical_duration_days > 0),
    is_active             BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE crop_growth_stages (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    crop_type_id UUID NOT NULL REFERENCES crop_types(id),
    code         VARCHAR(40)  NOT NULL,                   -- SEEDLING, TILLERING, FLOWERING, RIPENING ...
    name         VARCHAR(100) NOT NULL,
    stage_order  SMALLINT NOT NULL CHECK (stage_order > 0),
    day_from     INT NOT NULL CHECK (day_from >= 0),      -- ngày sau gieo/trồng
    day_to       INT NOT NULL,
    description  TEXT,
    CONSTRAINT ck_crop_growth_stages_days CHECK (day_to >= day_from),
    CONSTRAINT uk_crop_growth_stages_code UNIQUE (crop_type_id, code),
    CONSTRAINT uk_crop_growth_stages_order UNIQUE (crop_type_id, stage_order),
    CONSTRAINT uk_crop_growth_stages_crop UNIQUE (id, crop_type_id)
);

-- Farming knowledge base
CREATE TABLE knowledge_categories (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id  UUID REFERENCES knowledge_categories(id),
    code       VARCHAR(40)  NOT NULL UNIQUE,
    name       VARCHAR(120) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_articles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id     UUID NOT NULL REFERENCES knowledge_categories(id),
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
CREATE INDEX idx_knowledge_articles_published ON knowledge_articles(category_id, published_at DESC)
    WHERE status = 'PUBLISHED' AND deleted_at IS NULL;
CREATE INDEX idx_knowledge_articles_crop ON knowledge_articles(crop_type_id) WHERE crop_type_id IS NOT NULL;
CREATE INDEX idx_knowledge_articles_service ON knowledge_articles(service_id) WHERE service_id IS NOT NULL;

-- Agronomy business rules: warn (WARNING) or block (BLOCK) harmful task combinations
--   TASK_CONFLICT     : service & related_service cannot be in the same order / same day on a field
--   MIN_INTERVAL      : related_service must be >= min_interval_hours after/before service on the same field
--                       (checked against order_tasks AND farming_logs history)
--   STAGE_RESTRICTION : service is harmful at growth_stage of crop_type
--   WEATHER_LIMIT     : crop-specific weather thresholds overriding services.max_*
CREATE TABLE agronomy_rules (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code                VARCHAR(40)  NOT NULL UNIQUE,
    name                     VARCHAR(200) NOT NULL,
    rule_type                VARCHAR(20)  NOT NULL CHECK (rule_type IN ('TASK_CONFLICT', 'MIN_INTERVAL', 'STAGE_RESTRICTION', 'WEATHER_LIMIT')),
    service_id               UUID NOT NULL REFERENCES services(id),
    related_service_id       UUID REFERENCES services(id),
    crop_type_id             UUID REFERENCES crop_types(id),          -- NULL = áp dụng mọi cây trồng
    growth_stage_id          UUID,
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
    CONSTRAINT fk_agronomy_rules_stage_crop FOREIGN KEY (growth_stage_id, crop_type_id)
        REFERENCES crop_growth_stages(id, crop_type_id),
    CONSTRAINT ck_agronomy_rules_stage_needs_crop CHECK (growth_stage_id IS NULL OR crop_type_id IS NOT NULL),
    CONSTRAINT ck_agronomy_rules_shape CHECK (
        (rule_type = 'TASK_CONFLICT'     AND related_service_id IS NOT NULL AND related_service_id <> service_id)
     OR (rule_type = 'MIN_INTERVAL'      AND related_service_id IS NOT NULL AND min_interval_hours IS NOT NULL)
     OR (rule_type = 'STAGE_RESTRICTION' AND growth_stage_id IS NOT NULL)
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
-- PHÂN HỆ 2. NÔNG TRẠI, GIS & NHẬT KÝ CANH TÁC
-- =====================================================================================================
CREATE TABLE farms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id       UUID NOT NULL REFERENCES app_users(id),
    name            VARCHAR(150) NOT NULL,
    area_code       VARCHAR(10) REFERENCES administrative_areas(code),
    address_text    TEXT,
    center_lat      DOUBLE PRECISION CHECK (center_lat BETWEEN -90 AND 90),
    center_lng      DOUBLE PRECISION CHECK (center_lng BETWEEN -180 AND 180),
    center_location GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(center_lat, center_lng)) STORED,
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ,
    CONSTRAINT uk_farms_id_farmer UNIQUE (id, farmer_id)
);
CREATE INDEX idx_farms_farmer ON farms(farmer_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_farms_center ON farms USING gist (center_location);

-- Field (thửa ruộng): boundary drawn on satellite map, sent as GeoJSON geometry; area auto-computed.
CREATE TABLE fields (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farm_id          UUID NOT NULL REFERENCES farms(id),
    code             VARCHAR(30)  NOT NULL,
    name             VARCHAR(150) NOT NULL,
    boundary_geojson JSONB NOT NULL,                                                  -- {"type":"Polygon",...}
    boundary         GEOMETRY(Polygon, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(boundary_geojson)) STORED,
    centroid         GEOGRAPHY(Point, 4326)  GENERATED ALWAYS AS (fn_geojson_centroid(boundary_geojson)) STORED,
    area_m2          NUMERIC(14, 2)          GENERATED ALWAYS AS (fn_geojson_area_m2(boundary_geojson)) STORED,
    soil_type        VARCHAR(20) CHECK (soil_type IN ('ALLUVIAL', 'ACID_SULFATE', 'SALINE', 'RED_BASALT', 'GREY', 'SANDY', 'OTHER')),
    irrigation_type  VARCHAR(20) CHECK (irrigation_type IN ('RAINFED', 'CANAL', 'DRIP', 'SPRINKLER', 'OTHER')),
    terrain_type     VARCHAR(20) CHECK (terrain_type IN ('FLAT', 'TERRACED', 'SLOPE', 'MIXED')),
    note             TEXT,
    status           VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ,
    CONSTRAINT ck_fields_boundary_valid CHECK (ST_IsValid(boundary)),
    CONSTRAINT ck_fields_area_positive CHECK (area_m2 > 0),
    CONSTRAINT uk_fields_id_farm UNIQUE (id, farm_id)
);
CREATE UNIQUE INDEX uk_fields_farm_code ON fields(farm_id, code) WHERE deleted_at IS NULL;
CREATE INDEX idx_fields_boundary ON fields USING gist (boundary);
CREATE INDEX idx_fields_centroid ON fields USING gist (centroid);

-- Obstacles / no-spray zones inside or near a field (power lines, trees, houses) — used by the simulator
CREATE TABLE field_obstacles (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id      UUID NOT NULL REFERENCES fields(id),
    obstacle_type VARCHAR(20) NOT NULL CHECK (obstacle_type IN ('POWER_LINE', 'TREE', 'POLE', 'BUILDING', 'WATER', 'NO_SPRAY_ZONE', 'OTHER')),
    geom_geojson  JSONB NOT NULL,
    geom          GEOMETRY(Geometry, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(geom_geojson)) STORED,
    height_m      NUMERIC(6, 2) CHECK (height_m >= 0),
    note          TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_field_obstacles_field ON field_obstacles(field_id);
CREATE INDEX idx_field_obstacles_geom ON field_obstacles USING gist (geom);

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

-- Admin-defined crop calendar template (e.g. RICE: day 7 phun cỏ, day 20 bón thúc ...)
CREATE TABLE crop_calendar_templates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    crop_type_id    UUID NOT NULL REFERENCES crop_types(id),
    growth_stage_id UUID,
    service_id      UUID REFERENCES services(id),
    day_offset      INT NOT NULL CHECK (day_offset >= 0),  -- ngày sau gieo
    title           VARCHAR(200) NOT NULL,
    description     TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_crop_calendar_templates_stage FOREIGN KEY (growth_stage_id, crop_type_id)
        REFERENCES crop_growth_stages(id, crop_type_id)
);
CREATE INDEX idx_crop_calendar_templates_crop ON crop_calendar_templates(crop_type_id, day_offset);

-- Concrete crop calendar of a season (generated from template or added manually)
CREATE TABLE crop_calendar_events (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    crop_season_id       UUID NOT NULL REFERENCES crop_seasons(id),
    template_id          UUID REFERENCES crop_calendar_templates(id),
    growth_stage_id      UUID REFERENCES crop_growth_stages(id),
    service_id           UUID REFERENCES services(id),     -- dịch vụ drone gợi ý
    order_task_id        UUID,                             -- FK added after order_tasks (deferred section)
    title                VARCHAR(200) NOT NULL,
    description          TEXT,
    planned_date         DATE NOT NULL,
    reminder_days_before SMALLINT NOT NULL DEFAULT 2 CHECK (reminder_days_before >= 0),
    source               VARCHAR(10) NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('TEMPLATE', 'MANUAL')),
    status               VARCHAR(10) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ORDERED', 'DONE', 'SKIPPED')),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_crop_calendar_events_season_date ON crop_calendar_events(crop_season_id, planned_date);
CREATE INDEX idx_crop_calendar_events_upcoming ON crop_calendar_events(planned_date) WHERE status = 'PLANNED';

-- Digital farming log per field (auto-written by the system on task completion, or manual by farmer)
CREATE TABLE farming_logs (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id          UUID NOT NULL REFERENCES fields(id),
    crop_season_id    UUID,
    activity_date     DATE NOT NULL,
    activity_type     VARCHAR(20) NOT NULL CHECK (activity_type IN (
                          'DRONE_SERVICE', 'MANUAL_SPRAYING', 'FERTILIZING', 'SEEDING', 'IRRIGATION', 'SURVEY', 'HARVEST', 'OTHER')),
    service_id        UUID REFERENCES services(id),
    order_task_id     UUID UNIQUE,                         -- FK added after order_tasks; 1 task -> 1 log
    source            VARCHAR(10) NOT NULL CHECK (source IN ('SYSTEM', 'MANUAL')),
    performed_by_name VARCHAR(150),
    description       TEXT,
    weather_note      VARCHAR(255),
    created_by        UUID REFERENCES app_users(id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ,
    CONSTRAINT fk_farming_logs_season_field FOREIGN KEY (crop_season_id, field_id) REFERENCES crop_seasons(id, field_id),
    CONSTRAINT ck_farming_logs_system_task CHECK (source = 'MANUAL' OR order_task_id IS NOT NULL)
);
CREATE INDEX idx_farming_logs_field_date ON farming_logs(field_id, activity_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_farming_logs_field_service ON farming_logs(field_id, service_id, activity_date DESC) WHERE deleted_at IS NULL;

-- Materials used in a log entry (thuốc, phân, giống) — platform does not sell them, only records them
CREATE TABLE farming_log_materials (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farming_log_id            UUID NOT NULL REFERENCES farming_logs(id) ON DELETE CASCADE,
    material_type             VARCHAR(20) NOT NULL CHECK (material_type IN (
                                  'INSECTICIDE', 'HERBICIDE', 'FUNGICIDE', 'FERTILIZER', 'SEED', 'GROWTH_REGULATOR', 'OTHER')),
    product_name              VARCHAR(150) NOT NULL,
    active_ingredient         VARCHAR(200),
    dosage_per_ha             NUMERIC(10, 3) CHECK (dosage_per_ha >= 0),
    total_quantity            NUMERIC(12, 3) CHECK (total_quantity >= 0),
    unit                      VARCHAR(10) NOT NULL CHECK (unit IN ('L', 'ML', 'KG', 'G', 'PACK')),
    supplied_by               VARCHAR(10) NOT NULL DEFAULT 'FARMER' CHECK (supplied_by IN ('FARMER', 'PARTNER')),
    pre_harvest_interval_days SMALLINT CHECK (pre_harvest_interval_days >= 0),  -- thời gian cách ly (PHI)
    note                      TEXT
);
CREATE INDEX idx_farming_log_materials_log ON farming_log_materials(farming_log_id);


-- =====================================================================================================
-- PHÂN HỆ 4. ĐỐI TÁC, THIẾT BỊ & NĂNG LỰC VẬN HÀNH
-- =====================================================================================================
-- partner_profiles.user_id = owner account (role PARTNER). INDIVIDUAL: owner flies himself.
-- BUSINESS: owns pilot sub-accounts (role PILOT) via pilot_profiles.
CREATE TABLE partner_profiles (
    user_id                  UUID PRIMARY KEY REFERENCES app_users(id),
    partner_type             VARCHAR(15) NOT NULL CHECK (partner_type IN ('INDIVIDUAL', 'BUSINESS')),
    display_name             VARCHAR(150) NOT NULL,
    business_name            VARCHAR(200),
    tax_code                 VARCHAR(20),
    business_license_no      VARCHAR(50),
    representative_name      VARCHAR(100),
    contact_phone            VARCHAR(20) NOT NULL,
    contact_email            VARCHAR(254),
    bio                      TEXT,
    area_code                VARCHAR(10) REFERENCES administrative_areas(code),
    address_text             TEXT,
    -- base (depot) location + service radius used by matching
    base_lat                 DOUBLE PRECISION CHECK (base_lat BETWEEN -90 AND 90),
    base_lng                 DOUBLE PRECISION CHECK (base_lng BETWEEN -180 AND 180),
    base_location            GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(base_lat, base_lng)) STORED,
    service_radius_km        NUMERIC(6, 2) NOT NULL DEFAULT 20 CHECK (service_radius_km > 0 AND service_radius_km <= 300),
    -- live location (optional, from mobile app)
    current_lat              DOUBLE PRECISION,
    current_lng              DOUBLE PRECISION,
    current_location         GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(current_lat, current_lng)) STORED,
    location_updated_at      TIMESTAMPTZ,
    -- review & operation (inherited state machine from Fix&Go)
    verification_status      VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    verification_note        TEXT,
    verified_by              UUID REFERENCES app_users(id),
    verified_at              TIMESTAMPTZ,
    availability             VARCHAR(10) NOT NULL DEFAULT 'OFFLINE' CHECK (availability IN ('ONLINE', 'BUSY', 'OFFLINE')),
    operational_status       VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (operational_status IN ('ACTIVE', 'LOWER_PRIORITY', 'SUSPENDED')),
    operational_status_until TIMESTAMPTZ,
    -- denormalized ranking stats (maintained by triggers / jobs) for fast matching ORDER BY
    rating_avg               NUMERIC(3, 2) NOT NULL DEFAULT 0 CHECK (rating_avg BETWEEN 0 AND 5),
    rating_count             INT NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
    completed_order_count    INT NOT NULL DEFAULT 0 CHECK (completed_order_count >= 0),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at               TIMESTAMPTZ,
    version                  BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT ck_partner_business_fields CHECK (
        partner_type = 'INDIVIDUAL' OR (business_name IS NOT NULL AND tax_code IS NOT NULL)),
    CONSTRAINT ck_partner_approved_has_base CHECK (
        verification_status <> 'APPROVED' OR (base_lat IS NOT NULL AND base_lng IS NOT NULL))
);
CREATE UNIQUE INDEX uk_partner_profiles_tax_code ON partner_profiles(tax_code) WHERE tax_code IS NOT NULL AND deleted_at IS NULL;
-- Matching hot path: only approved, not suspended partners participate
CREATE INDEX idx_partner_profiles_matching_geo ON partner_profiles USING gist (base_location)
    WHERE verification_status = 'APPROVED' AND operational_status <> 'SUSPENDED' AND deleted_at IS NULL;
CREATE INDEX idx_partner_profiles_current_geo ON partner_profiles USING gist (current_location)
    WHERE current_location IS NOT NULL;
CREATE INDEX idx_partner_profiles_review_queue ON partner_profiles(created_at) WHERE verification_status = 'PENDING';

-- Every person who flies: owner of an INDIVIDUAL partner (is_owner) or pilot sub-account of a BUSINESS partner
CREATE TABLE pilot_profiles (
    user_id            UUID PRIMARY KEY REFERENCES app_users(id),
    partner_id         UUID NOT NULL REFERENCES partner_profiles(user_id),
    is_owner           BOOLEAN NOT NULL DEFAULT FALSE,
    employee_code      VARCHAR(30),
    status             VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
    years_experience   SMALLINT CHECK (years_experience >= 0),
    total_flight_hours NUMERIC(10, 1) NOT NULL DEFAULT 0 CHECK (total_flight_hours >= 0),
    joined_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    left_at            TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at         TIMESTAMPTZ,
    CONSTRAINT ck_pilot_owner_is_partner CHECK (NOT is_owner OR user_id = partner_id)
);
CREATE UNIQUE INDEX uk_pilot_profiles_owner ON pilot_profiles(partner_id) WHERE is_owner;
CREATE UNIQUE INDEX uk_pilot_profiles_employee_code ON pilot_profiles(partner_id, employee_code) WHERE employee_code IS NOT NULL;
CREATE INDEX idx_pilot_profiles_partner ON pilot_profiles(partner_id) WHERE status = 'ACTIVE' AND deleted_at IS NULL;

-- Business partner invites a pilot by phone (from Fix&Go shop_invitations)
CREATE TABLE pilot_invitations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id      UUID NOT NULL REFERENCES partner_profiles(user_id),
    invited_by      UUID NOT NULL REFERENCES app_users(id),
    invitee_phone   VARCHAR(20)  NOT NULL,
    invitee_name    VARCHAR(100) NOT NULL,
    status          VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
    invitee_user_id UUID REFERENCES app_users(id),
    expires_at      TIMESTAMPTZ NOT NULL,
    responded_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uk_pilot_invitations_pending ON pilot_invitations(partner_id, invitee_phone) WHERE status = 'PENDING';
CREATE INDEX idx_pilot_invitations_phone ON pilot_invitations(invitee_phone, status);

-- Legal documents of the partner (CCCD, giấy phép kinh doanh, bảo hiểm ...) — Admin review
CREATE TABLE partner_documents (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id    UUID NOT NULL REFERENCES partner_profiles(user_id),
    document_type VARCHAR(30) NOT NULL CHECK (document_type IN (
                      'ID_CARD_FRONT', 'ID_CARD_BACK', 'BUSINESS_LICENSE', 'TAX_REGISTRATION', 'LIABILITY_INSURANCE', 'OTHER')),
    document_no   VARCHAR(50),
    storage_key   TEXT NOT NULL,
    expires_at    DATE,
    review_status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    review_note   TEXT,
    reviewed_by   UUID REFERENCES app_users(id),
    reviewed_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_partner_documents_partner ON partner_documents(partner_id);
CREATE INDEX idx_partner_documents_review_queue ON partner_documents(created_at) WHERE review_status = 'PENDING';

-- Pilot certificates (chứng chỉ điều khiển UAV, tập huấn thuốc BVTV ...) — waiting for Admin approval
CREATE TABLE pilot_certificates (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pilot_user_id     UUID NOT NULL REFERENCES pilot_profiles(user_id),
    certificate_type  VARCHAR(30) NOT NULL CHECK (certificate_type IN (
                          'UAV_PILOT_LICENSE', 'PESTICIDE_HANDLING', 'MANUFACTURER_TRAINING', 'OTHER')),
    certificate_no    VARCHAR(60) NOT NULL,
    issuing_authority VARCHAR(150),
    issued_date       DATE NOT NULL,
    expiry_date       DATE,
    storage_key       TEXT NOT NULL,
    review_status     VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
    review_note       TEXT,
    reviewed_by       UUID REFERENCES app_users(id),
    reviewed_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at        TIMESTAMPTZ,
    CONSTRAINT ck_pilot_certificates_dates CHECK (expiry_date IS NULL OR expiry_date >= issued_date),
    CONSTRAINT uk_pilot_certificates_no UNIQUE (certificate_type, certificate_no)
);
CREATE INDEX idx_pilot_certificates_pilot ON pilot_certificates(pilot_user_id, review_status);
CREATE INDEX idx_pilot_certificates_review_queue ON pilot_certificates(created_at) WHERE review_status = 'PENDING';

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
    status                VARCHAR(15) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'INACTIVE', 'RETIRED')),
    review_status         VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    review_note           TEXT,
    reviewed_by           UUID REFERENCES app_users(id),
    reviewed_at           TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at            TIMESTAMPTZ,
    version               BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT uk_drones_serial UNIQUE (brand, serial_number)
);
CREATE UNIQUE INDEX uk_drones_registration ON drones(registration_no) WHERE registration_no IS NOT NULL;
CREATE INDEX idx_drones_partner_ready ON drones(partner_id)
    WHERE status = 'ACTIVE' AND review_status = 'APPROVED' AND deleted_at IS NULL;
CREATE INDEX idx_drones_review_queue ON drones(created_at) WHERE review_status = 'PENDING';

-- Hardware modules mounted on a drone (spray / spread / survey)
CREATE TABLE drone_modules (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    drone_id            UUID NOT NULL REFERENCES drones(id),
    module_type_id      UUID NOT NULL REFERENCES hardware_module_types(id),
    serial_number       VARCHAR(80),
    tank_capacity_l     NUMERIC(6, 1) CHECK (tank_capacity_l > 0),       -- phun
    hopper_capacity_kg  NUMERIC(6, 1) CHECK (hopper_capacity_kg > 0),    -- rải
    swath_width_m       NUMERIC(5, 2) CHECK (swath_width_m > 0),         -- bề rộng phun/rải
    flow_rate_l_per_min NUMERIC(6, 2) CHECK (flow_rate_l_per_min > 0),
    sensor_spec         VARCHAR(150),                                    -- khảo sát: RGB 20MP / Multispectral 5 band
    extra_spec          JSONB,
    status              VARCHAR(15) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'RETIRED')),
    review_status       VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by         UUID REFERENCES app_users(id),
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at          TIMESTAMPTZ
);
CREATE UNIQUE INDEX uk_drone_modules_type ON drone_modules(drone_id, module_type_id) WHERE deleted_at IS NULL;
-- Matching: "which drones carry an approved, active module of type X?"
CREATE INDEX idx_drone_modules_matching ON drone_modules(module_type_id, drone_id)
    WHERE status = 'ACTIVE' AND review_status = 'APPROVED' AND deleted_at IS NULL;

-- Partner price list for sub-services and add-ons (bảng giá)
CREATE TABLE partner_price_lists (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id        UUID NOT NULL REFERENCES partner_profiles(user_id),
    service_id        UUID REFERENCES services(id),
    addon_id          UUID REFERENCES service_addons(id),
    pricing_unit      VARCHAR(10) NOT NULL CHECK (pricing_unit IN ('PER_HA', 'PER_ORDER', 'PER_HOUR', 'FIXED', 'PERCENT')),
    unit_price        NUMERIC(14, 0) CHECK (unit_price >= 0),
    percent_rate      NUMERIC(5, 4)  CHECK (percent_rate > 0 AND percent_rate <= 1),
    min_charge_amount NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (min_charge_amount >= 0),
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from    TIMESTAMPTZ NOT NULL DEFAULT now(),
    effective_to      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_partner_price_target CHECK (num_nonnulls(service_id, addon_id) = 1),
    CONSTRAINT ck_partner_price_value CHECK (
        (pricing_unit = 'PERCENT' AND percent_rate IS NOT NULL AND addon_id IS NOT NULL)
        OR (pricing_unit <> 'PERCENT' AND unit_price IS NOT NULL)),
    CONSTRAINT ck_partner_price_range CHECK (effective_to IS NULL OR effective_to > effective_from),
    CONSTRAINT ex_partner_price_no_overlap EXCLUDE USING gist (
        partner_id WITH =,
        COALESCE(service_id, addon_id) WITH =,
        tstzrange(effective_from, effective_to, '[)') WITH &&)
        WHERE (is_active)
);
-- Matching: partners that currently price service X
CREATE INDEX idx_partner_price_lists_service ON partner_price_lists(service_id, partner_id)
    WHERE is_active AND service_id IS NOT NULL;
CREATE INDEX idx_partner_price_lists_addon ON partner_price_lists(addon_id, partner_id)
    WHERE is_active AND addon_id IS NOT NULL;

-- Weekly working hours (lịch rảnh định kỳ). day_of_week: ISO 1=Mon..7=Sun
CREATE TABLE partner_weekly_schedules (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id  UUID NOT NULL REFERENCES partner_profiles(user_id),
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    start_time  TIME NOT NULL,
    end_time    TIME NOT NULL,
    CONSTRAINT ck_partner_weekly_time CHECK (end_time > start_time),
    CONSTRAINT uk_partner_weekly UNIQUE (partner_id, day_of_week, start_time)
);

-- Busy / unavailable periods (nghỉ, bảo trì, bận việc ngoài nền tảng). Booked jobs live in task_assignments.
CREATE TABLE partner_unavailabilities (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id    UUID NOT NULL REFERENCES partner_profiles(user_id),
    pilot_user_id UUID REFERENCES pilot_profiles(user_id),   -- NULL = cả partner
    drone_id      UUID REFERENCES drones(id),                -- NULL = không gắn drone cụ thể
    reason_type   VARCHAR(20) NOT NULL CHECK (reason_type IN ('DAY_OFF', 'MAINTENANCE', 'EXTERNAL_JOB', 'WEATHER', 'OTHER')),
    start_at      TIMESTAMPTZ NOT NULL,
    end_at        TIMESTAMPTZ NOT NULL,
    note          TEXT,
    created_by    UUID REFERENCES app_users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_partner_unavailability_range CHECK (end_at > start_at)
);
CREATE INDEX idx_partner_unavailabilities_period ON partner_unavailabilities
    USING gist (partner_id, tstzrange(start_at, end_at, '[)'));


-- -----------------------------------------------------------------------------------------------------
-- Pricing / commission / matching configuration (Admin) — non-overlapping effective ranges (RB-25)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE commission_configs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope_type      VARCHAR(15) NOT NULL CHECK (scope_type IN ('GLOBAL', 'PARTNER_TYPE', 'HARDWARE_GROUP', 'PARTNER')),
    scope_value     VARCHAR(50),                             -- NULL | INDIVIDUAL/BUSINESS | group code | partner uuid
    commission_rate NUMERIC(5, 4) NOT NULL CHECK (commission_rate >= 0 AND commission_rate <= 1),
    commission_base VARCHAR(15) NOT NULL DEFAULT 'ORDER_TOTAL' CHECK (commission_base IN ('ORDER_TOTAL', 'SERVICE_TOTAL')),
    effective_from  TIMESTAMPTZ NOT NULL,
    effective_to    TIMESTAMPTZ,
    created_by      UUID REFERENCES app_users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_commission_scope CHECK ((scope_type = 'GLOBAL') = (scope_value IS NULL)),
    CONSTRAINT ex_commission_no_overlap EXCLUDE USING gist (
        scope_type WITH =, COALESCE(scope_value, '') WITH =,
        tstzrange(effective_from, effective_to, '[)') WITH &&)
);

-- Travel surcharge: base mobilization fee + per km beyond free_km (merges Fix&Go call_out_fee + travel_fee)
CREATE TABLE travel_fee_configs (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope_type     VARCHAR(10) NOT NULL CHECK (scope_type IN ('GLOBAL', 'AREA')),
    scope_value    VARCHAR(10) REFERENCES administrative_areas(code),
    base_fee       NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (base_fee >= 0),
    per_km_amount  NUMERIC(14, 0) NOT NULL CHECK (per_km_amount >= 0),
    free_km        NUMERIC(8, 1)  NOT NULL DEFAULT 0 CHECK (free_km >= 0),
    max_fee        NUMERIC(14, 0) CHECK (max_fee >= 0),
    effective_from TIMESTAMPTZ NOT NULL,
    effective_to   TIMESTAMPTZ,
    created_by     UUID REFERENCES app_users(id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_travel_fee_scope CHECK ((scope_type = 'GLOBAL') = (scope_value IS NULL)),
    CONSTRAINT ex_travel_fee_no_overlap EXCLUDE USING gist (
        scope_type WITH =, COALESCE(scope_value, '') WITH =,
        tstzrange(effective_from, effective_to, '[)') WITH &&)
);

-- Combo discount for multi-task orders
CREATE TABLE combo_discount_rules (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                  VARCHAR(40)  NOT NULL UNIQUE,
    name                  VARCHAR(150) NOT NULL,
    description           TEXT,
    min_task_count        SMALLINT NOT NULL DEFAULT 2 CHECK (min_task_count >= 2),
    min_distinct_services SMALLINT NOT NULL DEFAULT 1 CHECK (min_distinct_services >= 1),
    min_total_area_ha     NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (min_total_area_ha >= 0),
    discount_type         VARCHAR(10) NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED')),
    discount_value        NUMERIC(14, 4) NOT NULL,
    max_discount_amount   NUMERIC(14, 0) CHECK (max_discount_amount >= 0),
    priority              INT NOT NULL DEFAULT 0,             -- cao hơn được xét trước; mỗi đơn áp tối đa 1 combo
    is_active             BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from        TIMESTAMPTZ NOT NULL,
    effective_to          TIMESTAMPTZ,
    created_by            UUID REFERENCES app_users(id),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_combo_discount_value CHECK (
        (discount_type = 'PERCENT' AND discount_value > 0 AND discount_value <= 1)
        OR (discount_type = 'FIXED' AND discount_value > 0)),
    CONSTRAINT ck_combo_range CHECK (effective_to IS NULL OR effective_to > effective_from)
);

-- Optional: the combo requires these services to be present together (e.g. phun + rải)
CREATE TABLE combo_discount_rule_services (
    rule_id    UUID NOT NULL REFERENCES combo_discount_rules(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(id),
    PRIMARY KEY (rule_id, service_id)
);

-- Matching rounds policy (from Fix&Go dispatch_policies): radius widens per round, offers time out
CREATE TABLE matching_policies (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope_type             VARCHAR(10) NOT NULL CHECK (scope_type IN ('GLOBAL', 'AREA')),
    scope_value            VARCHAR(10) REFERENCES administrative_areas(code),
    round_no               INT NOT NULL CHECK (round_no >= 1),
    search_radius_km       NUMERIC(6, 2) NOT NULL CHECK (search_radius_km > 0),
    offer_timeout_seconds  INT NOT NULL CHECK (offer_timeout_seconds > 0),
    max_offers             SMALLINT NOT NULL DEFAULT 5 CHECK (max_offers > 0),   -- top-N được mời mỗi vòng
    include_lower_priority BOOLEAN NOT NULL DEFAULT FALSE,
    is_final_round         BOOLEAN NOT NULL DEFAULT FALSE,
    weight_distance        NUMERIC(4, 3) NOT NULL DEFAULT 0.6 CHECK (weight_distance BETWEEN 0 AND 1),
    weight_rating          NUMERIC(4, 3) NOT NULL DEFAULT 0.4 CHECK (weight_rating BETWEEN 0 AND 1),
    effective_from         TIMESTAMPTZ NOT NULL,
    effective_to           TIMESTAMPTZ,
    CONSTRAINT ck_matching_policy_scope CHECK ((scope_type = 'GLOBAL') = (scope_value IS NULL)),
    CONSTRAINT ck_matching_policy_weights CHECK (weight_distance + weight_rating = 1),
    CONSTRAINT ex_matching_policy_no_overlap EXCLUDE USING gist (
        scope_type WITH =, COALESCE(scope_value, '') WITH =, round_no WITH =,
        tstzrange(effective_from, effective_to, '[)') WITH &&)
);


-- =====================================================================================================
-- PHÂN HỆ 5. ĐƠN HÀNG, BÁO GIÁ & ĐIỀU PHỐI (MATCHING)
--   Order lifecycle:
--   DRAFT -> PENDING_MATCHING -> MATCHING -> QUOTED -> CONTRACT_PENDING -> AWAITING_PAYMENT -> SCHEDULED
--         -> IN_PROGRESS -> AWAITING_ACCEPTANCE -> COMPLETED
--   side exits: CANCELLED | NO_PARTNER_FOUND | EXPIRED | DISPUTED
-- =====================================================================================================
CREATE TABLE service_orders (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code          VARCHAR(20) NOT NULL UNIQUE,
    farmer_id           UUID NOT NULL REFERENCES app_users(id),
    farm_id             UUID NOT NULL,
    partner_id          UUID REFERENCES partner_profiles(user_id),   -- set when an offer is accepted
    order_type          VARCHAR(15) NOT NULL CHECK (order_type IN ('SINGLE_TASK', 'MULTI_TASK')),
    status              VARCHAR(25) NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
                            'DRAFT', 'PENDING_MATCHING', 'MATCHING', 'QUOTED', 'CONTRACT_PENDING', 'AWAITING_PAYMENT',
                            'SCHEDULED', 'IN_PROGRESS', 'AWAITING_ACCEPTANCE', 'COMPLETED',
                            'DISPUTED', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED')),
    preferred_start_date DATE NOT NULL,
    preferred_end_date   DATE NOT NULL,
    preferred_time_slot  VARCHAR(10) NOT NULL DEFAULT 'ANY' CHECK (preferred_time_slot IN ('EARLY_MORNING', 'MORNING', 'AFTERNOON', 'EVENING', 'ANY')),
    -- service point used by matching (normally centroid of the first field)
    service_lat         DOUBLE PRECISION NOT NULL CHECK (service_lat BETWEEN -90 AND 90),
    service_lng         DOUBLE PRECISION NOT NULL CHECK (service_lng BETWEEN -180 AND 180),
    service_location    GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(service_lat, service_lng)) STORED,
    service_area_code   VARCHAR(10) REFERENCES administrative_areas(code),
    total_area_ha       NUMERIC(10, 4) NOT NULL CHECK (total_area_ha > 0),   -- snapshot = sum(order_tasks.area_ha)
    contact_name        VARCHAR(100),
    contact_phone       VARCHAR(20) NOT NULL,
    note                TEXT,
    approved_quote_id   UUID,                              -- FK added after quotes
    scheduled_start_at  TIMESTAMPTZ,
    scheduled_end_at    TIMESTAMPTZ,
    submitted_at        TIMESTAMPTZ,
    matched_at          TIMESTAMPTZ,
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    cancelled_at        TIMESTAMPTZ,
    cancelled_by        UUID REFERENCES app_users(id),
    cancellation_source VARCHAR(10) CHECK (cancellation_source IN ('FARMER', 'PARTNER', 'ADMIN', 'SYSTEM')),
    cancellation_reason TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    version             BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT fk_service_orders_farm_owner FOREIGN KEY (farm_id, farmer_id) REFERENCES farms(id, farmer_id),
    CONSTRAINT uk_service_orders_id_farm UNIQUE (id, farm_id),
    CONSTRAINT ck_service_orders_dates CHECK (preferred_end_date >= preferred_start_date),
    CONSTRAINT ck_service_orders_schedule CHECK (scheduled_end_at IS NULL OR scheduled_end_at > scheduled_start_at),
    CONSTRAINT ck_service_orders_partner_after_match CHECK (
        status IN ('DRAFT', 'PENDING_MATCHING', 'MATCHING', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED') OR partner_id IS NOT NULL),
    CONSTRAINT ck_service_orders_cancel CHECK (status <> 'CANCELLED' OR (cancelled_at IS NOT NULL AND cancellation_source IS NOT NULL))
);
CREATE INDEX idx_service_orders_farmer_status_created ON service_orders(farmer_id, status, created_at DESC, id DESC);
CREATE INDEX idx_service_orders_partner_status ON service_orders(partner_id, status, scheduled_start_at) WHERE partner_id IS NOT NULL;
CREATE INDEX idx_service_orders_status_created ON service_orders(status, created_at)
    WHERE status IN ('PENDING_MATCHING', 'MATCHING', 'QUOTED', 'CONTRACT_PENDING', 'AWAITING_PAYMENT', 'AWAITING_ACCEPTANCE');
CREATE INDEX idx_service_orders_location ON service_orders USING gist (service_location);   -- heat-map / order density
CREATE INDEX idx_service_orders_preferred_dates ON service_orders(preferred_start_date, preferred_end_date)
    WHERE status IN ('PENDING_MATCHING', 'MATCHING');

-- One line per (sub-service x field). SINGLE_TASK = 1 row, MULTI_TASK = n rows.
CREATE TABLE order_tasks (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id              UUID NOT NULL,
    farm_id               UUID NOT NULL,                  -- integrity helper: field must belong to the order's farm
    line_no               SMALLINT NOT NULL CHECK (line_no > 0),
    sequence_no           SMALLINT NOT NULL DEFAULT 1 CHECK (sequence_no > 0),   -- thứ tự thực hiện
    service_id            UUID NOT NULL REFERENCES services(id),
    field_id              UUID NOT NULL,
    crop_season_id        UUID,
    growth_stage_id       UUID REFERENCES crop_growth_stages(id),   -- snapshot giai đoạn lúc đặt
    area_ha               NUMERIC(10, 4) NOT NULL CHECK (area_ha > 0),
    planned_date          DATE,
    material_supplied_by  VARCHAR(10) NOT NULL DEFAULT 'NONE' CHECK (material_supplied_by IN ('NONE', 'FARMER', 'PARTNER')),
    material_description  TEXT,                            -- tên thuốc/phân, liều lượng dự kiến
    status                VARCHAR(15) NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                              'PENDING', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'CANCELLED')),
    started_at            TIMESTAMPTZ,
    completed_at          TIMESTAMPTZ,
    note                  TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_order_tasks_order_farm FOREIGN KEY (order_id, farm_id) REFERENCES service_orders(id, farm_id) ON DELETE CASCADE,
    CONSTRAINT fk_order_tasks_field_farm FOREIGN KEY (field_id, farm_id) REFERENCES fields(id, farm_id),
    CONSTRAINT fk_order_tasks_season_field FOREIGN KEY (crop_season_id, field_id) REFERENCES crop_seasons(id, field_id),
    CONSTRAINT uk_order_tasks_line UNIQUE (order_id, line_no),
    CONSTRAINT uk_order_tasks_service_field UNIQUE (order_id, service_id, field_id),
    CONSTRAINT ck_order_tasks_material CHECK (material_supplied_by = 'NONE' OR material_description IS NOT NULL)
);
CREATE INDEX idx_order_tasks_order ON order_tasks(order_id, sequence_no);
CREATE INDEX idx_order_tasks_field_date ON order_tasks(field_id, planned_date);       -- agronomy MIN_INTERVAL check
CREATE INDEX idx_order_tasks_service ON order_tasks(service_id);

CREATE TABLE order_task_addons (
    order_task_id UUID NOT NULL REFERENCES order_tasks(id) ON DELETE CASCADE,
    addon_id      UUID NOT NULL REFERENCES service_addons(id),
    quantity      NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    note          VARCHAR(255),
    PRIMARY KEY (order_task_id, addon_id)
);

-- Result of agronomy rule evaluation at booking time (audit + farmer acknowledgement of WARNINGs)
CREATE TABLE order_agronomy_checks (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id               UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
    rule_id                UUID NOT NULL REFERENCES agronomy_rules(id),
    order_task_id          UUID REFERENCES order_tasks(id) ON DELETE CASCADE,
    related_order_task_id  UUID REFERENCES order_tasks(id) ON DELETE CASCADE,
    related_farming_log_id UUID REFERENCES farming_logs(id),        -- conflict with past activity
    severity               VARCHAR(10) NOT NULL CHECK (severity IN ('WARNING', 'BLOCK')),
    message_snapshot       TEXT NOT NULL,
    outcome                VARCHAR(15) NOT NULL CHECK (outcome IN ('WARNED', 'ACKNOWLEDGED', 'BLOCKED', 'OVERRIDDEN')),
    acknowledged_by        UUID REFERENCES app_users(id),
    acknowledged_at        TIMESTAMPTZ,
    checked_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_order_agronomy_block CHECK (severity = 'WARNING' OR outcome IN ('BLOCKED', 'OVERRIDDEN')),
    CONSTRAINT ck_order_agronomy_ack CHECK (outcome <> 'ACKNOWLEDGED' OR acknowledged_at IS NOT NULL)
);
CREATE INDEX idx_order_agronomy_checks_order ON order_agronomy_checks(order_id);

-- Weather snapshot (Weather API) at booking / approval / check-in
CREATE TABLE weather_snapshots (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
    order_task_id        UUID REFERENCES order_tasks(id) ON DELETE CASCADE,
    snapshot_type        VARCHAR(15) NOT NULL CHECK (snapshot_type IN ('BOOKING', 'APPROVAL', 'PRE_FLIGHT', 'CHECK_IN')),
    provider             VARCHAR(30) NOT NULL,             -- OPENWEATHER, WEATHERAPI ...
    lat                  DOUBLE PRECISION NOT NULL,
    lng                  DOUBLE PRECISION NOT NULL,
    forecast_for         TIMESTAMPTZ NOT NULL,
    temperature_c        NUMERIC(4, 1),
    humidity_pct         SMALLINT CHECK (humidity_pct BETWEEN 0 AND 100),
    wind_speed_ms        NUMERIC(4, 1) CHECK (wind_speed_ms >= 0),
    wind_gust_ms         NUMERIC(4, 1) CHECK (wind_gust_ms >= 0),
    wind_direction_deg   SMALLINT CHECK (wind_direction_deg BETWEEN 0 AND 360),
    rain_probability_pct SMALLINT CHECK (rain_probability_pct BETWEEN 0 AND 100),
    precipitation_mm     NUMERIC(6, 2) CHECK (precipitation_mm >= 0),
    weather_code         VARCHAR(20),
    flyability           VARCHAR(15) NOT NULL CHECK (flyability IN ('FLYABLE', 'MARGINAL', 'NOT_FLYABLE')),
    raw_payload          JSONB,
    captured_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_weather_snapshots_order ON weather_snapshots(order_id, captured_at);

-- Matching round (from Fix&Go dispatch_rounds)
CREATE TABLE matching_rounds (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES service_orders(id),
    policy_id           UUID NOT NULL REFERENCES matching_policies(id),
    round_no            INT NOT NULL CHECK (round_no >= 1),
    search_radius_km    NUMERIC(6, 2) NOT NULL,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at          TIMESTAMPTZ NOT NULL,
    ended_at            TIMESTAMPTZ,
    end_reason          VARCHAR(15) CHECK (end_reason IN ('ACCEPTED', 'TIMEOUT', 'ALL_DECLINED', 'CANCELLED', 'NO_CANDIDATE')),
    candidate_count     INT NOT NULL DEFAULT 0 CHECK (candidate_count >= 0),
    no_candidate_reason VARCHAR(25) CHECK (no_candidate_reason IN (
                            'NO_PARTNER_IN_RADIUS', 'NO_HARDWARE_MATCH', 'NO_SERVICE_PRICE', 'NO_AVAILABILITY', 'ALL_SUSPENDED')),
    CONSTRAINT uk_matching_rounds_order_round UNIQUE (order_id, round_no),
    CONSTRAINT ck_matching_rounds_expiry CHECK (expires_at > started_at)
);
CREATE INDEX idx_matching_rounds_open ON matching_rounds(expires_at) WHERE ended_at IS NULL;

-- Offer sent to a partner = lời mời / phản hồi (from Fix&Go order_assignments)
CREATE TABLE matching_offers (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES service_orders(id),
    round_id            UUID REFERENCES matching_rounds(id),
    partner_id          UUID NOT NULL REFERENCES partner_profiles(user_id),
    source              VARCHAR(20) NOT NULL CHECK (source IN ('AUTO_MATCH', 'FARMER_SELECTED', 'ADMIN_ASSIGN')),
    status              VARCHAR(12) NOT NULL DEFAULT 'OFFERED' CHECK (status IN (
                            'OFFERED', 'ACCEPTED', 'DECLINED', 'TIMEOUT', 'WITHDRAWN', 'SUPERSEDED')),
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
    CONSTRAINT uk_matching_offers_round_partner UNIQUE (round_id, partner_id),
    CONSTRAINT ck_matching_offers_response CHECK (status IN ('OFFERED', 'TIMEOUT', 'SUPERSEDED', 'WITHDRAWN') OR responded_at IS NOT NULL),
    CONSTRAINT ck_matching_offers_decline CHECK (status <> 'DECLINED' OR decline_reason_code IS NOT NULL)
);
CREATE UNIQUE INDEX uk_matching_offers_one_accepted ON matching_offers(order_id) WHERE status = 'ACCEPTED';
CREATE INDEX idx_matching_offers_partner_inbox ON matching_offers(partner_id, status, expires_at);
CREATE INDEX idx_matching_offers_timeout ON matching_offers(expires_at) WHERE status = 'OFFERED';
CREATE INDEX idx_matching_offers_order ON matching_offers(order_id, offered_at);

-- Quotation by the matched partner (revisions). Amount breakdown kept from Fix&Go (RB-47).
CREATE TABLE quotes (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id               UUID NOT NULL REFERENCES service_orders(id),
    partner_id             UUID NOT NULL REFERENCES partner_profiles(user_id),
    matching_offer_id      UUID REFERENCES matching_offers(id),
    revision_no            INT NOT NULL CHECK (revision_no >= 1),
    status                 VARCHAR(12) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'APPROVED', 'DECLINED', 'SUPERSEDED', 'EXPIRED')),
    service_amount         NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (service_amount >= 0),
    addon_amount           NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (addon_amount >= 0),
    travel_fee_amount      NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (travel_fee_amount >= 0),
    surcharge_amount       NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (surcharge_amount >= 0),   -- địa hình, gấp ...
    combo_discount_amount  NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (combo_discount_amount >= 0),
    total_amount           NUMERIC(14, 0) NOT NULL CHECK (total_amount >= 0),
    travel_distance_km     NUMERIC(8, 2) CHECK (travel_distance_km >= 0),
    travel_fee_config_id   UUID REFERENCES travel_fee_configs(id),
    combo_discount_rule_id UUID REFERENCES combo_discount_rules(id),
    valid_until            TIMESTAMPTZ,
    sent_at                TIMESTAMPTZ,
    decided_by             UUID REFERENCES app_users(id),
    decided_at             TIMESTAMPTZ,
    decline_reason         TEXT,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_quotes_order_revision UNIQUE (order_id, revision_no),
    CONSTRAINT uk_quotes_id_order UNIQUE (id, order_id),
    CONSTRAINT ck_quotes_total CHECK (
        total_amount = service_amount + addon_amount + travel_fee_amount + surcharge_amount - combo_discount_amount),
    CONSTRAINT ck_quotes_combo CHECK (combo_discount_amount = 0 OR combo_discount_rule_id IS NOT NULL)
);
CREATE UNIQUE INDEX uk_quotes_one_sent ON quotes(order_id) WHERE status = 'SENT';
CREATE UNIQUE INDEX uk_quotes_one_approved ON quotes(order_id) WHERE status = 'APPROVED';

CREATE TABLE quote_items (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_id      UUID NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
    line_no       INT NOT NULL CHECK (line_no > 0),
    item_type     VARCHAR(10) NOT NULL CHECK (item_type IN ('SERVICE', 'ADDON', 'TRAVEL', 'SURCHARGE', 'DISCOUNT')),
    order_task_id UUID REFERENCES order_tasks(id),
    service_id    UUID REFERENCES services(id),
    addon_id      UUID REFERENCES service_addons(id),
    description   VARCHAR(255) NOT NULL,
    quantity      NUMERIC(12, 4) NOT NULL CHECK (quantity > 0),
    unit          VARCHAR(10) NOT NULL CHECK (unit IN ('HA', 'ORDER', 'HOUR', 'KM', 'ITEM')),
    unit_price    NUMERIC(14, 0) NOT NULL CHECK (unit_price >= 0),
    line_amount   NUMERIC(14, 0) NOT NULL CHECK (line_amount >= 0),     -- luôn dương; DISCOUNT được trừ theo item_type
    CONSTRAINT uk_quote_items_line UNIQUE (quote_id, line_no),
    CONSTRAINT ck_quote_items_refs CHECK (
        (item_type = 'SERVICE' AND service_id IS NOT NULL AND order_task_id IS NOT NULL AND addon_id IS NULL)
     OR (item_type = 'ADDON'   AND addon_id IS NOT NULL AND order_task_id IS NOT NULL)
     OR (item_type IN ('TRAVEL', 'SURCHARGE', 'DISCOUNT') AND service_id IS NULL AND addon_id IS NULL))
);
CREATE INDEX idx_quote_items_task ON quote_items(order_task_id) WHERE order_task_id IS NOT NULL;

-- Concrete drone + pilot allocated to a task (business partner assigns; individual = himself).
-- EXCLUDE prevents double-booking the same drone or pilot in overlapping time windows.
CREATE TABLE task_assignments (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_task_id    UUID NOT NULL REFERENCES order_tasks(id),
    drone_id         UUID NOT NULL REFERENCES drones(id),
    pilot_user_id    UUID NOT NULL REFERENCES pilot_profiles(user_id),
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

-- Full status audit trail (kept from Fix&Go)
CREATE TABLE order_status_history (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    UUID NOT NULL REFERENCES service_orders(id),
    from_status VARCHAR(25),
    to_status   VARCHAR(25) NOT NULL,
    changed_by  UUID REFERENCES app_users(id),
    actor_type  VARCHAR(10) NOT NULL CHECK (actor_type IN ('FARMER', 'PARTNER', 'PILOT', 'ADMIN', 'SYSTEM')),
    note        TEXT,
    metadata    JSONB,
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_status_history_order ON order_status_history(order_id, changed_at);


-- =====================================================================================================
-- PHÂN HỆ 6. HỢP ĐỒNG ĐIỆN TỬ, ESCROW & VÍ
-- =====================================================================================================
CREATE TABLE contract_templates (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code           VARCHAR(40)  NOT NULL,
    version_no     INT NOT NULL CHECK (version_no >= 1),
    title          VARCHAR(200) NOT NULL,
    body_template  TEXT NOT NULL,                          -- placeholders {{farmer_name}}, {{total_amount}} ...
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by     UUID REFERENCES app_users(id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_contract_templates_version UNIQUE (code, version_no)
);

CREATE TABLE contracts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_no      VARCHAR(30) NOT NULL UNIQUE,
    order_id         UUID NOT NULL,
    quote_id         UUID NOT NULL,
    template_id      UUID NOT NULL REFERENCES contract_templates(id),
    farmer_id        UUID NOT NULL REFERENCES app_users(id),
    partner_id       UUID NOT NULL REFERENCES partner_profiles(user_id),
    content_snapshot TEXT NOT NULL,                        -- rendered, immutable legal text
    content_hash     VARCHAR(64) NOT NULL,                 -- SHA-256 of content_snapshot
    total_amount     NUMERIC(14, 0) NOT NULL CHECK (total_amount >= 0),
    document_url     TEXT,                                 -- PDF
    status           VARCHAR(20) NOT NULL DEFAULT 'PENDING_SIGNATURES' CHECK (status IN (
                         'PENDING_SIGNATURES', 'PARTIALLY_SIGNED', 'SIGNED', 'VOIDED', 'EXPIRED')),
    expires_at       TIMESTAMPTZ,
    signed_at        TIMESTAMPTZ,
    voided_at        TIMESTAMPTZ,
    void_reason      TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_contracts_quote_order FOREIGN KEY (quote_id, order_id) REFERENCES quotes(id, order_id),
    CONSTRAINT ck_contracts_signed CHECK (status <> 'SIGNED' OR signed_at IS NOT NULL)
);
CREATE UNIQUE INDEX uk_contracts_one_active_per_order ON contracts(order_id) WHERE status NOT IN ('VOIDED', 'EXPIRED');

CREATE TABLE contract_signatures (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id         UUID NOT NULL REFERENCES contracts(id),
    signer_user_id      UUID NOT NULL REFERENCES app_users(id),
    signer_party        VARCHAR(10) NOT NULL CHECK (signer_party IN ('FARMER', 'PARTNER')),
    signature_method    VARCHAR(10) NOT NULL CHECK (signature_method IN ('OTP', 'CLICKWRAP', 'DRAWN')),
    otp_challenge_id    UUID REFERENCES otp_challenges(id),
    signature_image_url TEXT,
    signed_content_hash VARCHAR(64) NOT NULL,              -- must equal contracts.content_hash
    ip_address          VARCHAR(45),
    user_agent          VARCHAR(255),
    device_id           UUID REFERENCES user_devices(id),
    signed_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uk_contract_signatures_party UNIQUE (contract_id, signer_party),
    CONSTRAINT ck_contract_signatures_otp CHECK (signature_method <> 'OTP' OR otp_challenge_id IS NOT NULL)
);

-- Pay-in from farmer (gateway / bank transfer / e-wallet) — funds go to platform escrow
CREATE TABLE payments (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL REFERENCES service_orders(id),
    payer_id                UUID NOT NULL REFERENCES app_users(id),
    purpose                 VARCHAR(20) NOT NULL DEFAULT 'ESCROW_DEPOSIT' CHECK (purpose IN ('ESCROW_DEPOSIT', 'ADDITIONAL_CHARGE')),
    method                  VARCHAR(15) NOT NULL CHECK (method IN ('GATEWAY', 'BANK_TRANSFER', 'E_WALLET')),
    provider                VARCHAR(20) NOT NULL,           -- VNPAY, MOMO, PAYOS, SANDBOX
    provider_transaction_id VARCHAR(100),
    amount                  NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    status                  VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED')),
    paid_at                 TIMESTAMPTZ,
    failure_reason          TEXT,
    raw_callback            JSONB,
    idempotency_key         VARCHAR(80) NOT NULL UNIQUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_payments_paid CHECK (status <> 'SUCCEEDED' OR paid_at IS NOT NULL)
);
CREATE UNIQUE INDEX uk_payments_provider_txn ON payments(provider, provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;
CREATE INDEX idx_payments_order_created ON payments(order_id, created_at DESC, id DESC);

-- One escrow per order: HELD -> RELEASED | REFUNDED | PARTIALLY_REFUNDED, DISPUTED freezes it
CREATE TABLE escrow_holds (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id              UUID NOT NULL UNIQUE REFERENCES service_orders(id),
    contract_id           UUID NOT NULL REFERENCES contracts(id),
    payment_id            UUID UNIQUE REFERENCES payments(id),
    partner_id            UUID NOT NULL REFERENCES partner_profiles(user_id),
    total_amount          NUMERIC(14, 0) NOT NULL CHECK (total_amount > 0),
    commission_config_id  UUID NOT NULL REFERENCES commission_configs(id),
    commission_rate       NUMERIC(5, 4) NOT NULL CHECK (commission_rate >= 0 AND commission_rate <= 1),   -- snapshot
    commission_amount     NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
    partner_payout_amount NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (partner_payout_amount >= 0),
    refunded_amount       NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
    status                VARCHAR(20) NOT NULL DEFAULT 'PENDING_DEPOSIT' CHECK (status IN (
                              'PENDING_DEPOSIT', 'HELD', 'DISPUTED', 'RELEASED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED')),
    held_at               TIMESTAMPTZ,
    auto_release_at       TIMESTAMPTZ,                       -- tự giải ngân nếu farmer không nghiệm thu
    released_at           TIMESTAMPTZ,
    refunded_at           TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    version               BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT ck_escrow_not_over_distributed CHECK (
        commission_amount + partner_payout_amount + refunded_amount <= total_amount),
    CONSTRAINT ck_escrow_settled_balanced CHECK (
        status NOT IN ('RELEASED', 'PARTIALLY_REFUNDED', 'REFUNDED')
        OR commission_amount + partner_payout_amount + refunded_amount = total_amount),
    CONSTRAINT ck_escrow_held_has_payment CHECK (status IN ('PENDING_DEPOSIT', 'CANCELLED') OR (payment_id IS NOT NULL AND held_at IS NOT NULL))
);
CREATE INDEX idx_escrow_holds_status ON escrow_holds(status, created_at);
CREATE INDEX idx_escrow_holds_auto_release ON escrow_holds(auto_release_at) WHERE status = 'HELD';
CREATE INDEX idx_escrow_holds_partner ON escrow_holds(partner_id, status);

-- Complaints & disputes (Admin decides refund / release / split)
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
    CONSTRAINT ck_disputes_resolved CHECK (
        status <> 'RESOLVED' OR (resolution_type IS NOT NULL AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL))
);
CREATE UNIQUE INDEX uk_disputes_one_open_per_order ON disputes(order_id) WHERE status IN ('OPEN', 'UNDER_REVIEW');
CREATE INDEX idx_disputes_queue ON disputes(status, created_at) WHERE status IN ('OPEN', 'UNDER_REVIEW');

CREATE TABLE dispute_messages (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id     UUID NOT NULL REFERENCES disputes(id),
    sender_id      UUID NOT NULL REFERENCES app_users(id),
    sender_party   VARCHAR(10) NOT NULL CHECK (sender_party IN ('FARMER', 'PARTNER', 'ADMIN')),
    message        TEXT NOT NULL,
    attachment_url TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_dispute_messages_dispute ON dispute_messages(dispute_id, created_at);

-- Immutable ledger of escrow movements
CREATE TABLE escrow_transactions (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    escrow_hold_id     UUID NOT NULL REFERENCES escrow_holds(id),
    txn_type           VARCHAR(20) NOT NULL CHECK (txn_type IN (
                           'HOLD', 'RELEASE', 'COMMISSION', 'REFUND', 'DISPUTE_FREEZE', 'DISPUTE_UNFREEZE')),
    amount             NUMERIC(14, 0) NOT NULL CHECK (amount >= 0),
    status             VARCHAR(10) NOT NULL DEFAULT 'SUCCEEDED' CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
    dispute_id         UUID REFERENCES disputes(id),
    provider_reference VARCHAR(100),                        -- refund txn id at gateway
    performed_by       UUID REFERENCES app_users(id),
    actor_type         VARCHAR(10) NOT NULL CHECK (actor_type IN ('FARMER', 'ADMIN', 'SYSTEM')),
    note               TEXT,
    idempotency_key    VARCHAR(80) NOT NULL UNIQUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_escrow_txn_amount CHECK (txn_type IN ('DISPUTE_FREEZE', 'DISPUTE_UNFREEZE') OR amount > 0)
);
CREATE INDEX idx_escrow_transactions_hold ON escrow_transactions(escrow_hold_id, created_at);

CREATE TABLE partner_wallets (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id UUID NOT NULL UNIQUE REFERENCES partner_profiles(user_id),
    balance    NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (balance >= 0),   -- số dư khả dụng
    currency   VARCHAR(3) NOT NULL DEFAULT 'VND',
    status     VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version    BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE partner_bank_accounts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id          UUID NOT NULL REFERENCES partner_profiles(user_id),
    bank_code           VARCHAR(20)  NOT NULL,             -- NAPAS BIN / short code
    bank_name           VARCHAR(100) NOT NULL,
    account_number      VARCHAR(30)  NOT NULL,
    account_holder_name VARCHAR(100) NOT NULL,
    is_default          BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at          TIMESTAMPTZ,
    CONSTRAINT uk_partner_bank_accounts UNIQUE (partner_id, bank_code, account_number)
);
CREATE UNIQUE INDEX uk_partner_bank_accounts_default ON partner_bank_accounts(partner_id) WHERE is_default AND deleted_at IS NULL;

CREATE TABLE withdrawal_requests (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id         UUID NOT NULL REFERENCES partner_wallets(id),
    bank_account_id   UUID NOT NULL REFERENCES partner_bank_accounts(id),
    amount            NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    fee_amount        NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
    net_amount        NUMERIC(14, 0) NOT NULL,
    bank_snapshot     JSONB NOT NULL,                       -- tài khoản tại thời điểm yêu cầu
    status            VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'PAID', 'FAILED', 'CANCELLED')),
    requested_by      UUID NOT NULL REFERENCES app_users(id),
    reviewed_by       UUID REFERENCES app_users(id),
    reviewed_at       TIMESTAMPTZ,
    reject_reason     TEXT,
    payout_reference  VARCHAR(100),
    paid_at           TIMESTAMPTZ,
    idempotency_key   VARCHAR(80) NOT NULL UNIQUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_withdrawal_net CHECK (net_amount = amount - fee_amount AND net_amount > 0),
    CONSTRAINT ck_withdrawal_paid CHECK (status <> 'PAID' OR paid_at IS NOT NULL)
);
CREATE INDEX idx_withdrawal_requests_queue ON withdrawal_requests(status, created_at) WHERE status IN ('PENDING', 'APPROVED');
CREATE INDEX idx_withdrawal_requests_wallet ON withdrawal_requests(wallet_id, created_at DESC);

-- Wallet ledger (biến động số dư). balance_after makes every row self-verifying.
CREATE TABLE wallet_transactions (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id             UUID NOT NULL REFERENCES partner_wallets(id),
    txn_type              VARCHAR(25) NOT NULL CHECK (txn_type IN (
                              'ESCROW_RELEASE', 'WITHDRAWAL', 'WITHDRAWAL_REVERSAL', 'ADJUSTMENT_CREDIT', 'ADJUSTMENT_DEBIT', 'PENALTY')),
    direction             VARCHAR(6) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT')),
    amount                NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    balance_before        NUMERIC(14, 0) NOT NULL CHECK (balance_before >= 0),
    balance_after         NUMERIC(14, 0) NOT NULL CHECK (balance_after >= 0),
    escrow_transaction_id UUID REFERENCES escrow_transactions(id),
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
        (txn_type <> 'ESCROW_RELEASE' OR escrow_transaction_id IS NOT NULL)
        AND (txn_type NOT IN ('WITHDRAWAL', 'WITHDRAWAL_REVERSAL') OR withdrawal_request_id IS NOT NULL))
);
CREATE INDEX idx_wallet_transactions_wallet ON wallet_transactions(wallet_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX uk_wallet_transactions_escrow ON wallet_transactions(escrow_transaction_id) WHERE escrow_transaction_id IS NOT NULL;


-- =====================================================================================================
-- PHÂN HỆ 7. THỰC THI HIỆN TRƯỜNG & MÔ PHỎNG BAY (FLIGHT SIMULATOR)
-- =====================================================================================================
-- GPS check-in / check-out at the field. distance & geofence result computed by trigger from fields.boundary.
CREATE TABLE field_checkins (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_task_id       UUID NOT NULL REFERENCES order_tasks(id),
    pilot_user_id       UUID NOT NULL REFERENCES pilot_profiles(user_id),
    drone_id            UUID REFERENCES drones(id),
    checkin_type        VARCHAR(10) NOT NULL CHECK (checkin_type IN ('CHECK_IN', 'CHECK_OUT')),
    lat                 DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng                 DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
    location            GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(lat, lng)) STORED,
    gps_accuracy_m      NUMERIC(7, 2) CHECK (gps_accuracy_m >= 0),
    distance_to_field_m NUMERIC(10, 2),                     -- 0 = bên trong ranh giới
    is_within_geofence  BOOLEAN NOT NULL DEFAULT FALSE,
    photo_storage_key   TEXT,
    device_id           UUID REFERENCES user_devices(id),
    captured_at         TIMESTAMPTZ NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_field_checkins_task ON field_checkins(order_task_id, captured_at);
CREATE INDEX idx_field_checkins_location ON field_checkins USING gist (location);

CREATE TABLE execution_evidences (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_task_id   UUID NOT NULL REFERENCES order_tasks(id),
    uploaded_by     UUID NOT NULL REFERENCES app_users(id),
    evidence_type   VARCHAR(20) NOT NULL CHECK (evidence_type IN (
                        'BEFORE_PHOTO', 'AFTER_PHOTO', 'VIDEO', 'MATERIAL_PHOTO', 'FLIGHT_LOG_FILE', 'NDVI_MAP', 'OTHER')),
    storage_key     TEXT NOT NULL,
    mime_type       VARCHAR(80) NOT NULL,
    file_size_bytes BIGINT CHECK (file_size_bytes > 0),
    sha256          VARCHAR(64),
    lat             DOUBLE PRECISION,
    lng             DOUBLE PRECISION,
    location        GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (fn_geog_point(lat, lng)) STORED,
    captured_at     TIMESTAMPTZ,
    description     VARCHAR(255),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_execution_evidences_task ON execution_evidences(order_task_id, evidence_type);

-- Flight mission: zig-zag (boustrophedon) plan generated from the field polygon + simulation parameters
CREATE TABLE flight_missions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id                UUID NOT NULL REFERENCES fields(id),
    order_task_id           UUID REFERENCES order_tasks(id),   -- NULL = mô phỏng tự do trên thửa ruộng
    drone_id                UUID REFERENCES drones(id),
    created_by              UUID NOT NULL REFERENCES app_users(id),
    pattern                 VARCHAR(15) NOT NULL DEFAULT 'ZIGZAG' CHECK (pattern IN ('ZIGZAG', 'PERIMETER', 'SPIRAL')),
    status                  VARCHAR(12) NOT NULL DEFAULT 'GENERATED' CHECK (status IN ('DRAFT', 'GENERATED', 'APPROVED', 'SIMULATED', 'EXECUTED', 'ARCHIVED')),
    -- input parameters
    altitude_m              NUMERIC(5, 2) NOT NULL CHECK (altitude_m > 0 AND altitude_m <= 120),
    speed_ms                NUMERIC(5, 2) NOT NULL CHECK (speed_ms > 0 AND speed_ms <= 20),
    swath_width_m           NUMERIC(5, 2) NOT NULL CHECK (swath_width_m > 0),
    line_spacing_m          NUMERIC(5, 2) NOT NULL CHECK (line_spacing_m > 0),
    heading_deg             NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (heading_deg >= 0 AND heading_deg < 360),
    edge_buffer_m           NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (edge_buffer_m >= 0),
    application_rate        NUMERIC(8, 2) CHECK (application_rate > 0),       -- L/ha hoặc kg/ha
    application_rate_unit   VARCHAR(10) CHECK (application_rate_unit IN ('L_PER_HA', 'KG_PER_HA')),
    tank_capacity_snapshot  NUMERIC(6, 1) CHECK (tank_capacity_snapshot > 0),
    battery_endurance_min   SMALLINT CHECK (battery_endurance_min > 0),
    -- generated outputs
    planned_path_geojson    JSONB,                                             -- LineString
    planned_path            GEOMETRY(LineString, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(planned_path_geojson)) STORED,
    total_distance_m        NUMERIC(12, 2) CHECK (total_distance_m >= 0),
    estimated_duration_s    INT CHECK (estimated_duration_s >= 0),
    pass_count              INT CHECK (pass_count >= 0),
    waypoint_count          INT CHECK (waypoint_count >= 0),
    estimated_refill_count  SMALLINT CHECK (estimated_refill_count >= 0),
    estimated_battery_swaps SMALLINT CHECK (estimated_battery_swaps >= 0),
    planned_coverage_m2     NUMERIC(14, 2) CHECK (planned_coverage_m2 >= 0),
    generator_version       VARCHAR(20),
    generated_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_flight_missions_rate CHECK ((application_rate IS NULL) = (application_rate_unit IS NULL))
);
CREATE INDEX idx_flight_missions_task ON flight_missions(order_task_id) WHERE order_task_id IS NOT NULL;
CREATE INDEX idx_flight_missions_field ON flight_missions(field_id, created_at DESC);
CREATE INDEX idx_flight_missions_path ON flight_missions USING gist (planned_path);

CREATE TABLE flight_waypoints (
    mission_id   UUID NOT NULL REFERENCES flight_missions(id) ON DELETE CASCADE,
    seq_no       INT NOT NULL CHECK (seq_no >= 0),
    lat          DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng          DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
    altitude_m   NUMERIC(5, 2) NOT NULL CHECK (altitude_m >= 0),
    speed_ms     NUMERIC(5, 2) CHECK (speed_ms >= 0),
    heading_deg  NUMERIC(5, 2) CHECK (heading_deg >= 0 AND heading_deg < 360),
    pass_no      INT CHECK (pass_no >= 0),                   -- đường bay thứ mấy trong zig-zag
    action       VARCHAR(12) NOT NULL DEFAULT 'WAYPOINT' CHECK (action IN (
                     'TAKEOFF', 'WAYPOINT', 'SPRAY_ON', 'SPRAY_OFF', 'TURN', 'REFILL', 'RTL', 'LAND')),
    hold_seconds SMALLINT NOT NULL DEFAULT 0 CHECK (hold_seconds >= 0),
    PRIMARY KEY (mission_id, seq_no)
);

-- Coverage log per sortie (actual from drone log, or simulated). coverage computed against the field polygon.
CREATE TABLE flight_coverage_logs (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_task_id         UUID NOT NULL REFERENCES order_tasks(id),
    mission_id            UUID REFERENCES flight_missions(id),
    drone_id              UUID REFERENCES drones(id),
    pilot_user_id         UUID REFERENCES pilot_profiles(user_id),
    source                VARCHAR(12) NOT NULL CHECK (source IN ('SIMULATOR', 'DRONE_LOG', 'MANUAL')),
    sortie_no             SMALLINT NOT NULL CHECK (sortie_no > 0),
    started_at            TIMESTAMPTZ NOT NULL,
    ended_at              TIMESTAMPTZ NOT NULL,
    flown_path_geojson    JSONB,
    flown_path            GEOMETRY(LineString, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(flown_path_geojson)) STORED,
    covered_area_geojson  JSONB,                                              -- Polygon/MultiPolygon
    covered_area          GEOMETRY(MultiPolygon, 4326) GENERATED ALWAYS AS (fn_geojson_to_multipolygon(covered_area_geojson)) STORED,
    covered_area_m2       NUMERIC(14, 2) CHECK (covered_area_m2 >= 0),       -- trigger: ∩ field boundary
    coverage_pct          NUMERIC(5, 2) CHECK (coverage_pct BETWEEN 0 AND 100),
    flown_distance_m      NUMERIC(12, 2) CHECK (flown_distance_m >= 0),
    avg_altitude_m        NUMERIC(5, 2),
    avg_speed_ms          NUMERIC(5, 2),
    sprayed_volume_l      NUMERIC(10, 2) CHECK (sprayed_volume_l >= 0),
    spread_weight_kg      NUMERIC(10, 2) CHECK (spread_weight_kg >= 0),
    battery_used_pct      SMALLINT CHECK (battery_used_pct BETWEEN 0 AND 100),
    raw_log_storage_key   TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_flight_coverage_time CHECK (ended_at >= started_at),
    CONSTRAINT uk_flight_coverage_sortie UNIQUE (order_task_id, source, sortie_no)
);
CREATE INDEX idx_flight_coverage_logs_task ON flight_coverage_logs(order_task_id, started_at);
CREATE INDEX idx_flight_coverage_logs_area ON flight_coverage_logs USING gist (covered_area);

-- Farmer acceptance (nghiệm thu). REJECTED leads to a dispute; is_auto = system auto-accept after timeout.
CREATE TABLE order_acceptances (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id              UUID NOT NULL REFERENCES service_orders(id),
    decided_by            UUID REFERENCES app_users(id),
    decision              VARCHAR(10) NOT NULL CHECK (decision IN ('ACCEPTED', 'REJECTED')),
    is_auto               BOOLEAN NOT NULL DEFAULT FALSE,
    coverage_pct_reported NUMERIC(5, 2) CHECK (coverage_pct_reported BETWEEN 0 AND 100),
    comment               TEXT,
    dispute_id            UUID REFERENCES disputes(id),
    decided_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_order_acceptances_actor CHECK (is_auto OR decided_by IS NOT NULL),
    CONSTRAINT ck_order_acceptances_reject CHECK (decision = 'ACCEPTED' OR comment IS NOT NULL)
);
CREATE UNIQUE INDEX uk_order_acceptances_accepted ON order_acceptances(order_id) WHERE decision = 'ACCEPTED';
CREATE INDEX idx_order_acceptances_order ON order_acceptances(order_id, decided_at);

CREATE TABLE reviews (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID NOT NULL UNIQUE REFERENCES service_orders(id),
    farmer_id            UUID NOT NULL REFERENCES app_users(id),
    partner_id           UUID NOT NULL REFERENCES partner_profiles(user_id),
    pilot_user_id        UUID REFERENCES pilot_profiles(user_id),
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
-- DEFERRED FOREIGN KEYS (circular / forward references)
-- =====================================================================================================
ALTER TABLE service_orders
    ADD CONSTRAINT fk_service_orders_approved_quote FOREIGN KEY (approved_quote_id, id) REFERENCES quotes(id, order_id);
ALTER TABLE crop_calendar_events
    ADD CONSTRAINT fk_crop_calendar_events_task FOREIGN KEY (order_task_id) REFERENCES order_tasks(id);
ALTER TABLE farming_logs
    ADD CONSTRAINT fk_farming_logs_task FOREIGN KEY (order_task_id) REFERENCES order_tasks(id);


-- =====================================================================================================
-- TRIGGERS / BUSINESS INVARIANTS THAT CHECK CONSTRAINTS CANNOT EXPRESS
-- =====================================================================================================

-- (a) Pilot rules: sub-accounts only for BUSINESS partners and must have role PILOT
CREATE OR REPLACE FUNCTION fn_enforce_pilot_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_partner_type VARCHAR(15);
    v_role         VARCHAR(20);
BEGIN
    SELECT partner_type INTO v_partner_type FROM partner_profiles WHERE user_id = NEW.partner_id;
    SELECT role INTO v_role FROM app_users WHERE id = NEW.user_id;
    IF NEW.is_owner THEN
        IF v_role <> 'PARTNER' THEN
            RAISE EXCEPTION 'Owner pilot % must have role PARTNER', NEW.user_id USING ERRCODE = 'check_violation';
        END IF;
    ELSE
        IF v_partner_type <> 'BUSINESS' THEN
            RAISE EXCEPTION 'Only BUSINESS partners can own pilot sub-accounts' USING ERRCODE = 'check_violation';
        END IF;
        IF v_role <> 'PILOT' THEN
            RAISE EXCEPTION 'Pilot sub-account % must have role PILOT', NEW.user_id USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_pilot_profiles_rules
    BEFORE INSERT OR UPDATE OF partner_id, is_owner ON pilot_profiles
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_pilot_rules();

-- (b) Drone + pilot must belong to the order's partner; drone must carry the module the service requires
CREATE OR REPLACE FUNCTION fn_enforce_task_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_order_partner  UUID;
    v_required_mod   UUID;
    v_drone_partner  UUID;
    v_pilot_partner  UUID;
BEGIN
    SELECT o.partner_id, s.required_module_type_id
      INTO v_order_partner, v_required_mod
      FROM order_tasks t
      JOIN service_orders o ON o.id = t.order_id
      JOIN services s       ON s.id = t.service_id
     WHERE t.id = NEW.order_task_id;

    SELECT partner_id INTO v_drone_partner FROM drones WHERE id = NEW.drone_id
       AND status = 'ACTIVE' AND review_status = 'APPROVED' AND deleted_at IS NULL;
    SELECT partner_id INTO v_pilot_partner FROM pilot_profiles WHERE user_id = NEW.pilot_user_id
       AND status = 'ACTIVE' AND deleted_at IS NULL;

    IF v_order_partner IS NULL
       OR v_drone_partner IS DISTINCT FROM v_order_partner
       OR v_pilot_partner IS DISTINCT FROM v_order_partner THEN
        RAISE EXCEPTION 'Drone/pilot must be active and belong to the partner of the order' USING ERRCODE = 'check_violation';
    END IF;

    IF v_required_mod IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM drone_modules m
         WHERE m.drone_id = NEW.drone_id AND m.module_type_id = v_required_mod
           AND m.status = 'ACTIVE' AND m.review_status = 'APPROVED' AND m.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Drone % lacks the hardware module required by the service', NEW.drone_id USING ERRCODE = 'check_violation';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pilot_certificates c
         WHERE c.pilot_user_id = NEW.pilot_user_id AND c.certificate_type = 'UAV_PILOT_LICENSE'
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
CREATE OR REPLACE FUNCTION fn_field_checkin_geofence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_boundary  geometry;
    v_tolerance NUMERIC;
BEGIN
    SELECT f.boundary INTO v_boundary
      FROM order_tasks t JOIN fields f ON f.id = t.field_id
     WHERE t.id = NEW.order_task_id;

    SELECT value_text::NUMERIC INTO v_tolerance FROM system_settings WHERE key = 'checkin.geofence_tolerance_m';
    v_tolerance := COALESCE(v_tolerance, 200);

    NEW.distance_to_field_m := ROUND(ST_Distance(fn_geog_point(NEW.lat, NEW.lng), v_boundary::geography)::NUMERIC, 2);
    NEW.is_within_geofence  := NEW.distance_to_field_m <= v_tolerance;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_field_checkins_geofence
    BEFORE INSERT OR UPDATE OF lat, lng, order_task_id ON field_checkins
    FOR EACH ROW EXECUTE FUNCTION fn_field_checkin_geofence();

-- (d) Coverage: covered area clipped to the field boundary, % of field area
CREATE OR REPLACE FUNCTION fn_flight_coverage_compute() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_boundary geometry;
    v_area     NUMERIC;
BEGIN
    IF NEW.covered_area_geojson IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT f.boundary, f.area_m2 INTO v_boundary, v_area
      FROM order_tasks t JOIN fields f ON f.id = t.field_id
     WHERE t.id = NEW.order_task_id;

    NEW.covered_area_m2 := ROUND(ST_Area(ST_Intersection(fn_geojson_to_geom(NEW.covered_area_geojson), v_boundary)::geography)::NUMERIC, 2);
    NEW.coverage_pct    := LEAST(100, ROUND(NEW.covered_area_m2 / NULLIF(v_area, 0) * 100, 2));
    RETURN NEW;
END $$;

CREATE TRIGGER trg_flight_coverage_compute
    BEFORE INSERT OR UPDATE OF covered_area_geojson, order_task_id ON flight_coverage_logs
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
-- MINIMAL SYSTEM SETTINGS (required by triggers / schedulers)
-- =====================================================================================================
INSERT INTO system_settings (key, value_text, value_type, description) VALUES
    ('checkin.geofence_tolerance_m',     '200', 'NUMBER', 'Max distance (m) from field boundary to accept GPS check-in'),
    ('escrow.auto_release_hours',        '72',  'NUMBER', 'Auto-release escrow if farmer does not accept / dispute'),
    ('order.acceptance_window_hours',    '48',  'NUMBER', 'Hours farmer has to accept completed work'),
    ('quote.validity_hours',             '24',  'NUMBER', 'Default validity of a SENT quote'),
    ('contract.signature_window_hours',  '24',  'NUMBER', 'Hours both parties have to sign the contract');


-- =====================================================================================================
-- REFERENCE: Partner matching query served by the indexes above
--   :order_id, :service_ids (uuid[]), :module_type_ids (uuid[]), :window_start, :window_end, :round_radius_km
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
--    AND NOT EXISTS (SELECT 1 FROM unnest(:module_type_ids) mt                             -- owns required hardware
--                     WHERE NOT EXISTS (SELECT 1 FROM drones d JOIN drone_modules m ON m.drone_id = d.id
--                                        WHERE d.partner_id = p.user_id AND d.status = 'ACTIVE' AND d.review_status = 'APPROVED'
--                                          AND d.deleted_at IS NULL AND m.module_type_id = mt
--                                          AND m.status = 'ACTIVE' AND m.review_status = 'APPROVED' AND m.deleted_at IS NULL))
--    AND NOT EXISTS (SELECT 1 FROM partner_unavailabilities u                              -- not on leave
--                     WHERE u.partner_id = p.user_id AND u.pilot_user_id IS NULL AND u.drone_id IS NULL
--                       AND tstzrange(u.start_at, u.end_at, '[)') && tstzrange(:window_start, :window_end, '[)'))
--  ORDER BY (p.operational_status = 'LOWER_PRIORITY'), distance_km, p.rating_avg DESC
--  LIMIT :max_offers;
-- =====================================================================================================
