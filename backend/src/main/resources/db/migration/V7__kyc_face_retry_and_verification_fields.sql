-- =====================================================================================================
-- V7: Cơ chế retry 3 lần xác thực khuôn mặt KYC & lưu trường ngày sinh / lịch sử lỗi đối chiếu
-- =====================================================================================================

-- 1. Mở rộng trạng thái kyc_status thêm RETRY_REQUIRED (thất bại lần 1 hoặc 2, chưa vào hàng đợi Admin)
ALTER TABLE app_users DROP CONSTRAINT IF EXISTS app_users_kyc_status_check;
ALTER TABLE app_users
    ADD CONSTRAINT app_users_kyc_status_check
        CHECK (kyc_status IN ('UNSUBMITTED', 'RETRY_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED'));

-- 2. Bổ sung cột đếm số lần thất bại xác thực khuôn mặt & chống double-submit cùng ảnh selfie cũ
ALTER TABLE app_users
    ADD COLUMN IF NOT EXISTS kyc_face_attempts INT NOT NULL DEFAULT 0
        CHECK (kyc_face_attempts >= 0 AND kyc_face_attempts <= 10),
    ADD COLUMN IF NOT EXISTS kyc_last_failed_selfie_key TEXT,
    ADD COLUMN IF NOT EXISTS kyc_last_failed_front_key TEXT,
    ADD COLUMN IF NOT EXISTS kyc_last_face_similarity NUMERIC(5, 2),
    ADD COLUMN IF NOT EXISTS kyc_date_of_birth DATE;

-- 3. Chỉ khóa unique số CCCD với hồ sơ đang PENDING (chờ Admin duyệt) hoặc APPROVED
--    để tránh tài khoản RETRY_REQUIRED nhập nhầm số CCCD làm kẹt tài khoản thật.
DROP INDEX IF EXISTS uk_app_users_kyc_id_number;
CREATE UNIQUE INDEX uk_app_users_kyc_id_number
    ON app_users (lower(kyc_id_number))
    WHERE kyc_id_number IS NOT NULL
      AND deleted_at IS NULL
      AND kyc_status IN ('PENDING', 'APPROVED');
