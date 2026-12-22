-- =====================================================================================================
-- V4: Xác thực danh tính KYC dùng chung cho cả 4 luồng (CCCD 2 mặt + ảnh chân dung, Admin duyệt)
-- =====================================================================================================

ALTER TABLE app_users
    ADD COLUMN IF NOT EXISTS kyc_status VARCHAR(15) NOT NULL DEFAULT 'UNSUBMITTED'
        CHECK (kyc_status IN ('UNSUBMITTED', 'PENDING', 'APPROVED', 'REJECTED')),
    ADD COLUMN IF NOT EXISTS kyc_id_number VARCHAR(20),
    ADD COLUMN IF NOT EXISTS kyc_front_key TEXT,
    ADD COLUMN IF NOT EXISTS kyc_back_key TEXT,
    ADD COLUMN IF NOT EXISTS kyc_selfie_key TEXT,
    ADD COLUMN IF NOT EXISTS kyc_note TEXT,
    ADD COLUMN IF NOT EXISTS kyc_reviewed_by UUID REFERENCES app_users(id),
    ADD COLUMN IF NOT EXISTS kyc_reviewed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uk_app_users_kyc_id_number
    ON app_users (lower(kyc_id_number))
    WHERE kyc_id_number IS NOT NULL AND deleted_at IS NULL AND kyc_status <> 'REJECTED';

CREATE INDEX IF NOT EXISTS idx_app_users_kyc_queue
    ON app_users (updated_at DESC)
    WHERE kyc_status = 'PENDING' AND deleted_at IS NULL;
