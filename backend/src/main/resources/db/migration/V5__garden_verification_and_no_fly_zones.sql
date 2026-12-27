-- =====================================================================================================
-- V5: Luồng 2 — Khai báo & Xác thực Vườn/Ruộng (Garden Verification) + Ảnh thực địa GPS + Vùng cấm bay
-- =====================================================================================================

ALTER TABLE fields
    ADD COLUMN IF NOT EXISTS crop_group VARCHAR(30) NOT NULL DEFAULT 'RICE'
        CHECK (crop_group IN ('RICE', 'FRUIT_TREE', 'INDUSTRIAL_CROP', 'VEGETABLE', 'OTHER')),
    ADD COLUMN IF NOT EXISTS crop_type VARCHAR(120),
    ADD COLUMN IF NOT EXISTS declared_area_ha NUMERIC(12, 4),
    ADD COLUMN IF NOT EXISTS measured_area_ha NUMERIC(12, 4),
    ADD COLUMN IF NOT EXISTS perimeter_m INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS area_mismatch_ratio NUMERIC(8, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS area_mismatch_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS difficult_terrain BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS province VARCHAR(100),
    ADD COLUMN IF NOT EXISTS address_text TEXT,
    ADD COLUMN IF NOT EXISTS centroid_lat DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS centroid_lng DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS review_status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (review_status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED')),
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES app_users(id),
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_fields_review_queue
    ON fields (updated_at DESC)
    WHERE review_status = 'PENDING_REVIEW' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS garden_photos (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_id       UUID NOT NULL REFERENCES fields(id),
    uploaded_by    UUID NOT NULL REFERENCES app_users(id),
    storage_key    TEXT NOT NULL,
    lat            DOUBLE PRECISION NOT NULL,
    lng            DOUBLE PRECISION NOT NULL,
    taken_at       TIMESTAMPTZ NOT NULL,
    inside_polygon BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_garden_photos_field
    ON garden_photos (field_id)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS no_fly_zones (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(150) NOT NULL,
    description      TEXT,
    geometry_geojson JSONB NOT NULL,
    geometry         GEOMETRY(Polygon, 4326) GENERATED ALWAYS AS (fn_geojson_to_geom(geometry_geojson)) STORED,
    valid_from       DATE,
    valid_to         DATE,
    active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_by       UUID REFERENCES app_users(id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ,
    CONSTRAINT ck_no_fly_zones_geom_valid CHECK (ST_IsValid(geometry)),
    CONSTRAINT ck_no_fly_zones_dates CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS idx_no_fly_zones_geom
    ON no_fly_zones USING gist (geometry);

CREATE INDEX IF NOT EXISTS idx_no_fly_zones_active
    ON no_fly_zones (active, valid_from, valid_to)
    WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_no_fly_zones_updated_at ON no_fly_zones;
CREATE TRIGGER trg_no_fly_zones_updated_at
    BEFORE UPDATE ON no_fly_zones
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE garden_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE no_fly_zones ENABLE ROW LEVEL SECURITY;
