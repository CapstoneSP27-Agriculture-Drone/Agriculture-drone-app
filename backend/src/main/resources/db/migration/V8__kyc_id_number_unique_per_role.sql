-- Khóa số CCCD duy nhất theo từng vai trò (role):
-- Cho phép cùng 1 CCCD dùng cho 1 tài khoản Khách hàng (FARMER) và 1 tài khoản Phi công (PARTNER),
-- nhưng chặn trùng trong cùng 1 vai trò khi hồ sơ đang chờ duyệt (PENDING) hoặc đã duyệt (APPROVED).
DROP INDEX IF EXISTS uk_app_users_kyc_id_number;
CREATE UNIQUE INDEX uk_app_users_kyc_id_number
    ON app_users (lower(kyc_id_number), role)
    WHERE kyc_id_number IS NOT NULL
      AND deleted_at IS NULL
      AND kyc_status IN ('PENDING', 'APPROVED');
