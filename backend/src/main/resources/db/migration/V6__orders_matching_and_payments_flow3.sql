-- =====================================================================================================
-- V6: Luồng 3 — Tạo hợp đồng (1 hợp đồng = 1 lần bay), Ghép đối tác đồng loạt, Cọc 50% & Webhook
-- =====================================================================================================

-- 1. Mở rộng service_orders khớp FLOWS_SPEC.md (21/12/2026)
ALTER TABLE service_orders DROP CONSTRAINT IF EXISTS service_orders_status_check;
ALTER TABLE service_orders
    ADD CONSTRAINT service_orders_status_check CHECK (status IN (
        'DRAFT', 'PENDING_MATCHING', 'MATCHING', 'QUOTED', 'CONTRACT_PENDING', 'AWAITING_PAYMENT',
        'PENDING_PARTNER', 'AWAITING_DEPOSIT', 'SCHEDULED', 'IN_PROGRESS',
        'AWAITING_ACCEPTANCE', 'PENDING_ACCEPTANCE', 'AWAITING_FINAL_PAYMENT',
        'COMPLETED', 'DISPUTED', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED'
    ));

ALTER TABLE service_orders DROP CONSTRAINT IF EXISTS ck_service_orders_partner_after_match;
ALTER TABLE service_orders
    ADD CONSTRAINT ck_service_orders_partner_after_match CHECK (
        status IN ('DRAFT', 'PENDING_MATCHING', 'MATCHING', 'PENDING_PARTNER', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED')
        OR partner_id IS NOT NULL
    );

ALTER TABLE service_orders
    ADD COLUMN IF NOT EXISTS field_id              UUID REFERENCES fields(id),
    ADD COLUMN IF NOT EXISTS drone_id              UUID REFERENCES drones(id),
    ADD COLUMN IF NOT EXISTS flight_date           DATE,
    ADD COLUMN IF NOT EXISTS pesticide_note        TEXT,
    ADD COLUMN IF NOT EXISTS distance_km           NUMERIC(8, 2) CHECK (distance_km IS NULL OR distance_km >= 0),
    ADD COLUMN IF NOT EXISTS fly_fee               NUMERIC(14, 0) CHECK (fly_fee IS NULL OR fly_fee >= 0),
    ADD COLUMN IF NOT EXISTS travel_fee            NUMERIC(14, 0) CHECK (travel_fee IS NULL OR travel_fee >= 0),
    ADD COLUMN IF NOT EXISTS surcharge             NUMERIC(14, 0) CHECK (surcharge IS NULL OR surcharge >= 0),
    ADD COLUMN IF NOT EXISTS quoted_total          NUMERIC(14, 0) CHECK (quoted_total IS NULL OR quoted_total >= 0),
    ADD COLUMN IF NOT EXISTS deposit_amount        NUMERIC(14, 0) CHECK (deposit_amount IS NULL OR deposit_amount >= 0),
    ADD COLUMN IF NOT EXISTS estimated_flight_km   NUMERIC(8, 2) CHECK (estimated_flight_km IS NULL OR estimated_flight_km >= 0),
    ADD COLUMN IF NOT EXISTS offer_expires_at      TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS hold_expires_at       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deposit_paid_at       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS contract_confirmed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancel_reason         VARCHAR(30) CHECK (
        cancel_reason IS NULL OR cancel_reason IN ('NO_PARTNER', 'HOLD_EXPIRED', 'CUSTOMER_CANCEL', 'PARTNER_CANCEL')
    );

CREATE INDEX IF NOT EXISTS idx_service_orders_partner_flight_date
    ON service_orders (partner_id, flight_date)
    WHERE partner_id IS NOT NULL AND flight_date IS NOT NULL
      AND status IN ('AWAITING_DEPOSIT', 'SCHEDULED', 'IN_PROGRESS');

CREATE INDEX IF NOT EXISTS idx_service_orders_offer_expiry
    ON service_orders (offer_expires_at)
    WHERE status = 'PENDING_PARTNER' AND offer_expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_service_orders_hold_expiry
    ON service_orders (hold_expires_at)
    WHERE status = 'AWAITING_DEPOSIT' AND hold_expires_at IS NOT NULL;

-- 2. Mở rộng matching_offers: thêm trạng thái CANCELLED (E6 partner hủy giải phóng uk_matching_offers_one_accepted) và seen_at
ALTER TABLE matching_offers DROP CONSTRAINT IF EXISTS matching_offers_status_check;
ALTER TABLE matching_offers
    ADD CONSTRAINT matching_offers_status_check CHECK (status IN (
        'OFFERED', 'ACCEPTED', 'DECLINED', 'TIMEOUT', 'WITHDRAWN', 'SUPERSEDED', 'CANCELLED'
    ));

ALTER TABLE matching_offers DROP CONSTRAINT IF EXISTS ck_matching_offers_response;
ALTER TABLE matching_offers
    ADD CONSTRAINT ck_matching_offers_response CHECK (
        status IN ('OFFERED', 'TIMEOUT', 'SUPERSEDED', 'WITHDRAWN', 'CANCELLED') OR responded_at IS NOT NULL
    );

ALTER TABLE matching_offers
    ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;

-- 3. Mở rộng contracts: cho phép quote_id NULL (Luồng 3 tính báo giá trực tiếp trên service_orders) và thêm confirmed_at
ALTER TABLE contracts
    ALTER COLUMN quote_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

-- 4. Đối tác: đếm số lần vi phạm hủy đơn (E6)
ALTER TABLE partner_profiles
    ADD COLUMN IF NOT EXISTS violation_count INT NOT NULL DEFAULT 0 CHECK (violation_count >= 0);

-- 5. Bảng payments: thanh toán 2 đợt (DEPOSIT 50% / FINAL) và hoàn tiền (REFUND) với webhook idempotency
CREATE TABLE IF NOT EXISTS payments (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID NOT NULL REFERENCES service_orders(id),
    payer_id             UUID NOT NULL REFERENCES app_users(id),
    type                 VARCHAR(15) NOT NULL CHECK (type IN ('DEPOSIT', 'FINAL', 'REFUND')),
    amount               NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    provider             VARCHAR(20) NOT NULL,
    gateway_ref          VARCHAR(100),
    checkout_url         TEXT,
    status               VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN (
                             'PENDING', 'PAID', 'FAILED', 'REFUND_PENDING', 'REFUNDED'
                         )),
    webhook_payload_hash VARCHAR(64) UNIQUE,
    raw_callback         JSONB,
    note                 TEXT,
    paid_at              TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    version              BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_payments_order_type ON payments (order_id, type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_gateway_ref ON payments (gateway_ref) WHERE gateway_ref IS NOT NULL;

DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;
CREATE TRIGGER trg_payments_updated_at
    BEFORE UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- 6. Bảng partner_earnings: ghi nhận thu nhập đối tác (E5 khách hủy muộn sau 24h & Luồng 4 quyết toán)
CREATE TABLE IF NOT EXISTS partner_earnings (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id          UUID NOT NULL REFERENCES service_orders(id),
    partner_id        UUID NOT NULL REFERENCES partner_profiles(user_id),
    gross_amount      NUMERIC(14, 0) NOT NULL CHECK (gross_amount >= 0),
    commission_amount NUMERIC(14, 0) NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
    net_amount        NUMERIC(14, 0) NOT NULL CHECK (net_amount >= 0),
    status            VARCHAR(15) NOT NULL DEFAULT 'HELD' CHECK (status IN ('HELD', 'RELEASED')),
    note              TEXT,
    released_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_earnings_partner ON partner_earnings (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_earnings_order ON partner_earnings (order_id);

DROP TRIGGER IF EXISTS trg_partner_earnings_updated_at ON partner_earnings;
CREATE TRIGGER trg_partner_earnings_updated_at
    BEFORE UPDATE ON partner_earnings
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE partner_earnings ENABLE ROW LEVEL SECURITY;

-- 7. Seed cấu hình tham số & bảng giá mặc định (FLOWS_SPEC §4 & Phương án A — không ghi đè nếu đã cấu hình)
INSERT INTO system_settings (key, value_text, value_type, description) VALUES
    ('MIN_LEAD_DAYS',                '7',      'NUMBER', 'Số ngày tối thiểu từ lúc đặt đến ngày bay'),
    ('OFFER_TIMEOUT_HOURS',          '12',     'NUMBER', 'Hạn đối tác nhận đơn (giờ)'),
    ('QUOTE_HOLD_MINUTES',           '30',     'NUMBER', 'Thời gian giữ chỗ chờ cọc 50% (phút)'),
    ('DEPOSIT_RATE',                 '0.50',   'NUMBER', 'Tỷ lệ đặt cọc khi chốt hợp đồng'),
    ('FREE_CANCEL_HOURS',            '24',     'NUMBER', 'Số giờ khách được hủy miễn phí sau khi cọc'),
    ('LATE_CANCEL_FORFEIT_RATE',     '0.50',   'NUMBER', 'Tỷ lệ mất cọc khi khách hủy sau 24 giờ'),
    ('COMMISSION_RATE',              '0.10',   'NUMBER', 'Tỷ lệ hoa hồng sàn'),
    ('DAILY_WORK_HOURS',             '8',      'NUMBER', 'Số giờ bay hiệu dụng mỗi ngày tính sức chứa'),
    ('FREE_KM',                      '5',      'NUMBER', 'Số km di chuyển miễn phí (đường chim bay)'),
    ('PRICE_PER_KM',                 '10000',  'NUMBER', 'Đơn giá phí di chuyển mỗi km vượt mức (VND)'),
    ('TERRAIN_SURCHARGE_RATE',       '0.20',   'NUMBER', 'Tỷ lệ phụ phí địa hình khó'),
    ('MIN_ORDER_FEE',                '300000', 'NUMBER', 'Phí hợp đồng tối thiểu (VND)'),
    ('PRICE_PER_HA.RICE',            '250000', 'NUMBER', 'Đơn giá phun lúa (VND/ha)'),
    ('PRICE_PER_HA.VEGETABLE',       '300000', 'NUMBER', 'Đơn giá phun rau màu (VND/ha)'),
    ('PRICE_PER_HA.INDUSTRIAL_CROP', '350000', 'NUMBER', 'Đơn giá phun cây công nghiệp (VND/ha)'),
    ('PRICE_PER_HA.FRUIT_TREE',      '450000', 'NUMBER', 'Đơn giá phun cây ăn trái (VND/ha)'),
    ('PRICE_PER_HA.OTHER',           '300000', 'NUMBER', 'Đơn giá phun cây trồng khác (VND/ha)')
ON CONFLICT (key) DO NOTHING;
