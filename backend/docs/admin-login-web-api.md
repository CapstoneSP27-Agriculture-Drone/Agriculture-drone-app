# API đăng nhập quản lý bằng email và mã OTP

Theo BPMN "W_Đăng Nhập (Admin)", chỉ khác một điểm: dùng email thay cho số điện thoại và SMS. Web gọi backend, backend điều phối Supabase Auth (tạo, gửi và kiểm tra mã OTP). Role trong hệ thống tên là `ADMIN`.

| Bước BPMN | API |
|---|---|
| 1 → 2.1 Nhập email, gửi mã | `POST /api/v1/admin/auth/otp` |
| 3 → 5.1 Nhập mã, kiểm tra role, nhận token | `POST /api/v1/admin/auth/verify` |

Hai API này **không cần** header `Authorization`. Web không có đăng ký.

## 1. Gửi mã

```http
POST /api/v1/admin/auth/otp
Content-Type: application/json

{ "email": "admin@example.com" }
```

Thành công: `204`, không có nội dung. Chuyển sang màn hình nhập OTP. Nút "Gửi lại mã" gọi lại chính API này.

| HTTP | `code` | Web nên làm |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Báo email không hợp lệ |
| 404 | `ACCOUNT_NOT_FOUND` | Báo chưa có tài khoản dùng email này |
| 429 | `OTP_HOURLY_LIMIT` | Bước 1.2: báo xin mã quá nhiều, thử lại sau. Mặc định 5 lần/giờ/email |
| 429 | `OTP_TOO_SOON` | Báo đợi ít nhất một phút rồi gửi lại. Supabase cũng trả lỗi này khi cả dự án hết lượt gửi email trong giờ |
| 502 | `EMAIL_SEND_FAILED`, `AUTH_UNAVAILABLE` | Báo thử lại sau |
| 503 | `EMAIL_NOT_CONFIGURED` | Báo hệ thống chưa bật gửi email |

## 2. Kiểm tra mã và đăng nhập

```http
POST /api/v1/admin/auth/verify
Content-Type: application/json

{ "email": "admin@example.com", "otp": "123456" }
```

Thành công: `200`

```json
{
  "accessToken": "...",
  "refreshToken": "...",
  "expiresIn": 3600,
  "user": { "id": "...", "fullName": "AgriDrone Admin", "role": "ADMIN", "status": "ACTIVE" }
}
```

`user` có cùng cấu trúc với `GET /api/v1/users/me`, ví dụ trên đã rút gọn.

| HTTP | `code` | Web nên làm |
|---|---|---|
| 400 | `OTP_INVALID_OR_EXPIRED` | Bước 3.2: báo mã sai hoặc hết hạn, cho nhập lại hoặc xin mã mới |
| 400 | `VALIDATION_ERROR` | Email không hợp lệ, hoặc mã không phải 6–10 chữ số |
| 403 | `NOT_ADMIN` | Bước 4.1: báo không có quyền vào web quản lý |
| 403 | `ACCOUNT_LOCKED` | Báo tài khoản đã bị khóa |
| 429 | `TOO_MANY_ATTEMPTS` | Báo thử lại sau ít phút |
| 502 | `AUTH_UNAVAILABLE` | Báo thử lại sau |

## 3. Lưu phiên ở Web

Token là phiên Supabase thật, nên Web giao lại cho `supabase-js` để tự lưu và tự làm mới:

```ts
await supabase.auth.setSession({
  access_token: res.accessToken,
  refresh_token: res.refreshToken,
});
```

Bỏ các lệnh `signInWithOtp` và `verifyOtp` ở màn hình đăng nhập. Các API khác vẫn gửi `Authorization: Bearer <access_token>` như cũ, và backend kiểm tra lại role trong DB ở mỗi request.

## 4. Cấu hình cần có

- Supabase: bật **Authentication → Sign In / Providers → Email**. Mẫu email phải có `{{ .Token }}` để hiện mã.
- Tài khoản phải có sẵn, với `role = ADMIN` và `status = ACTIVE` trong bảng `agri_drone.app_users`.
- Backend: `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
- Tùy chọn: biến môi trường `AGRIDRONE_ADMINLOGIN_OTPMAXPERHOUR` để đổi số lần xin mã mỗi giờ.
