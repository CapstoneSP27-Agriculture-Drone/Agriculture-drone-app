-- =====================================================================================================
-- V3: Bổ sung các cột nghiệp vụ Luồng 1 (Đăng ký đối tác & drone)
-- =====================================================================================================

-- 1. Hồ sơ bay đối tác: ngày sinh & vùng phục vụ đa giác tùy chọn (bên cạnh tâm base_lat/base_lng + bán kính)
ALTER TABLE partner_profiles
    ADD COLUMN IF NOT EXISTS date_of_birth DATE,
    ADD COLUMN IF NOT EXISTS service_area_geojson JSONB;

-- 2. Giấy phép điều khiển UAV: hạng giấy phép & mốc đã nhắc sắp hết hạn (30 ngày)
ALTER TABLE partner_documents
    ADD COLUMN IF NOT EXISTS license_class VARCHAR(30)
        CHECK (license_class IS NULL OR license_class IN ('BASIC_UNDER_2KG', 'EQUIPMENT_CONTROL')),
    ADD COLUMN IF NOT EXISTS expiry_notified_at TIMESTAMPTZ;

-- 3. Drone: hạn đăng ký, ảnh giấy chứng nhận đăng ký, thông số phun & năng suất (ha/giờ)
ALTER TABLE drones
    ADD COLUMN IF NOT EXISTS registration_expiry_date DATE,
    ADD COLUMN IF NOT EXISTS registration_doc_key TEXT,
    ADD COLUMN IF NOT EXISTS registration_expiry_notified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS tank_capacity_l NUMERIC(8, 2) CHECK (tank_capacity_l IS NULL OR tank_capacity_l > 0),
    ADD COLUMN IF NOT EXISTS swath_width_m NUMERIC(6, 2) CHECK (swath_width_m IS NULL OR swath_width_m > 0),
    ADD COLUMN IF NOT EXISTS productivity_ha_per_hour NUMERIC(8, 2)
        CHECK (productivity_ha_per_hour IS NULL OR productivity_ha_per_hour > 0);

-- Đảm bảo serial_number không trùng trên toàn hệ thống đối với các drone chưa xóa mềm
CREATE UNIQUE INDEX IF NOT EXISTS uk_drones_serial_global
    ON drones (lower(serial_number))
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_partner_documents_expiry
    ON partner_documents (expiry_date)
    WHERE expiry_date IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_drones_registration_expiry
    ON drones (registration_expiry_date)
    WHERE registration_expiry_date IS NOT NULL AND deleted_at IS NULL;
