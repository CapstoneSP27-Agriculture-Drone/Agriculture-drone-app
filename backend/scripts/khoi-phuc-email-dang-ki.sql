-- Phiên bản 0.1 (31/12/2026)
-- Khôi phục email cho tài khoản tạo bằng form đăng ký khi PublicRegistrationService còn truyền ngược
-- email và họ tên: cột email đang chứa họ tên, email thật chỉ còn bên auth.users của Supabase.
-- Chạy 1 lần trong Supabase → SQL Editor, SAU KHI đã deploy bản sửa. Chạy lại cũng không ảnh hưởng gì.
-- Schema mặc định là agri_drone; thay lại nếu DB_SCHEMA của bạn khác.

-- 1. Xem trước các dòng sẽ sửa
SELECT u.id, u.role, u.full_name, u.email AS email_dang_luu, a.email AS email_dung
FROM agri_drone.app_users u
JOIN auth.users a ON a.id = u.id
WHERE u.deleted_at IS NULL
  AND u.email NOT LIKE '%@%'
  AND a.email IS NOT NULL;

-- 2. Sửa
UPDATE agri_drone.app_users u
SET email = lower(a.email), updated_at = now(), version = u.version + 1
FROM auth.users a
WHERE a.id = u.id
  AND u.deleted_at IS NULL
  AND u.email NOT LIKE '%@%'
  AND a.email IS NOT NULL;
