-- M_Đơn Chưa Hoàn Thành v0.5 (30/12/2026):
-- 1. Bổ sung trạng thái PARTIALLY_DONE và các trường thực thi / phun tiếp / kết thúc sớm cho service_orders
ALTER TABLE service_orders DROP CONSTRAINT IF EXISTS service_orders_status_check;
ALTER TABLE service_orders ADD CONSTRAINT service_orders_status_check CHECK (status IN (
    'DRAFT', 'PENDING_MATCHING', 'MATCHING', 'QUOTED', 'CONTRACT_PENDING', 'AWAITING_PAYMENT',
    'PENDING_PARTNER', 'AWAITING_DEPOSIT', 'SCHEDULED', 'IN_PROGRESS', 'PARTIALLY_DONE',
    'AWAITING_ACCEPTANCE', 'PENDING_ACCEPTANCE', 'AWAITING_FINAL_PAYMENT',
    'COMPLETED', 'DISPUTED', 'CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED'
));

ALTER TABLE service_orders
    ADD COLUMN IF NOT EXISTS planned_days                INTEGER        NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS trip_fee                    NUMERIC(14, 0),
    ADD COLUMN IF NOT EXISTS extra_trip_fee              NUMERIC(14, 0) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS sprayed_area_ha             NUMERIC(10, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS days_flown                  INTEGER        NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS resume_date                 DATE,
    ADD COLUMN IF NOT EXISTS proposed_resume_date        DATE,
    ADD COLUMN IF NOT EXISTS resume_deadline             DATE,
    ADD COLUMN IF NOT EXISTS first_unplanned_partial_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS progress_reminded_at        TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS admin_contact_escalated_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS early_settlement_total      NUMERIC(14, 0),
    ADD COLUMN IF NOT EXISTS early_settlement_final_due  NUMERIC(14, 0),
    ADD COLUMN IF NOT EXISTS early_settlement_confirmed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS early_settlement_dispute_note TEXT,
    ADD COLUMN IF NOT EXISTS final_payment_due_at        TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS partner_advance_released_at TIMESTAMPTZ;

-- 2. Nhật ký từng lần phun (Bước 3.1)
CREATE TABLE IF NOT EXISTS execution_logs (
    id                   UUID           PRIMARY KEY,
    order_id             UUID           NOT NULL REFERENCES service_orders(id),
    drone_id             UUID           REFERENCES drones(id),
    partner_id           UUID           NOT NULL REFERENCES partner_profiles(user_id),
    flight_date          DATE           NOT NULL,
    sprayed_area_ha      NUMERIC(10, 4) NOT NULL,
    unfinished_reason    TEXT,
    flight_log_photo_url TEXT,
    planned_continuation BOOLEAN        NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ    NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_execution_logs_order ON execution_logs(order_id, created_at);

-- 3. Vi phạm phi công (3 vi phạm trong 90 ngày -> khóa nhận đơn mới 30 ngày)
CREATE TABLE IF NOT EXISTS partner_violations (
    id          UUID        PRIMARY KEY,
    partner_id  UUID        NOT NULL REFERENCES partner_profiles(user_id),
    order_id    UUID        REFERENCES service_orders(id),
    recorded_by UUID        NOT NULL REFERENCES app_users(id),
    reason      TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_partner_violations_partner ON partner_violations(partner_id, created_at DESC);

ALTER TABLE partner_profiles
    ADD COLUMN IF NOT EXISTS booking_suspended_until TIMESTAMPTZ;

-- 4. Ví khách hàng (trừ ví trước / hoàn cọc dư) & khóa đặt đơn khi nợ quá 3 ngày
ALTER TABLE app_users
    ADD COLUMN IF NOT EXISTS wallet_balance       NUMERIC(14, 0) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS order_booking_locked BOOLEAN        NOT NULL DEFAULT FALSE;

-- 5. Tham số nghiệp vụ M_Đơn Chưa Hoàn Thành v0.5
INSERT INTO system_settings (key, value_text, value_type, description) VALUES
    ('RESUME_MAX_DAYS',        '3',  'NUMBER', 'Số ngày tối đa để phun tiếp sau lần báo chưa hoàn thành đầu tiên ngoài kế hoạch'),
    ('UNFINISHED_REPLY_HOURS', '24', 'NUMBER', 'Số giờ chờ phi công trả lời sau khi nhắc cuối ngày trước khi báo Admin'),
    ('MAX_SPRAY_DAYS',         '3',  'NUMBER', 'Số ngày phun liền nhau tối đa cho vườn lớn'),
    ('UNPAID_LOCK_DAYS',       '3',  'NUMBER', 'Số ngày quá hạn thanh toán cuối thì khóa khách đặt đơn mới'),
    ('UNPAID_RELEASE_DAYS',    '7',  'NUMBER', 'Số ngày quá hạn thanh toán cuối thì trả trước cho phi công từ tiền đã thu')
ON CONFLICT (key) DO NOTHING;
