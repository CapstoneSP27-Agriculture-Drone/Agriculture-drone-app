-- Phiên bản 0.1 (31/12/2026) · M_Đăng kí khách hàng v0.8, M_Đăng kí phi công v0.10

-- 1. Kết quả so khuôn mặt trước khi có tài khoản: backend tự đếm số lần thử theo CCCD + vai trò,
--    form đăng ký không gửi số lần thử lên nữa. Dòng được xóa khi đăng ký xong hoặc sau 24 giờ.
CREATE TABLE registration_face_checks (
    id                UUID         PRIMARY KEY,
    role              VARCHAR(20)  NOT NULL,
    id_number_hash    VARCHAR(64)  NOT NULL,
    status            VARCHAR(20)  NOT NULL CHECK (status IN ('RETRY', 'PASSED', 'MANUAL_REVIEW')),
    attempts          INTEGER      NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    front_hash        VARCHAR(64),
    selfie_hash       VARCHAR(64),
    ocr_full_name     VARCHAR(200),
    ocr_date_of_birth DATE,
    note              TEXT,
    expires_at        TIMESTAMPTZ  NOT NULL,
    CONSTRAINT uk_registration_face_checks UNIQUE (role, id_number_hash)
);
CREATE INDEX ix_registration_face_checks_expires_at ON registration_face_checks (expires_at);
ALTER TABLE registration_face_checks ENABLE ROW LEVEL SECURITY;

-- 2. Một số điện thoại dùng được cho 1 tài khoản Khách hàng và 1 tài khoản Phi công, giống CCCD (V8).
DROP INDEX IF EXISTS uk_app_users_phone;
CREATE UNIQUE INDEX uk_app_users_phone
    ON app_users (phone, role)
    WHERE phone IS NOT NULL
      AND deleted_at IS NULL;
