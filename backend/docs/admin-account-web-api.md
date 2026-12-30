# API quản lý tài khoản và đổi role

Dành cho trang **Tài khoản** trên web quản lý. Mọi API cần `Authorization: Bearer <access_token>` của tài khoản `ADMIN`. Người khác nhận `403`, chưa đăng nhập nhận `401`.

| Việc | API |
|---|---|
| Danh sách, lọc, tìm kiếm | `GET /api/v1/admin/accounts` |
| Chi tiết | `GET /api/v1/admin/accounts/{id}` |
| Đổi role | `PATCH /api/v1/admin/accounts/{id}/role` |
| Khóa, mở khóa | `PATCH /api/v1/admin/users/{id}/status` |

Các giá trị:

| Trường | Giá trị |
|---|---|
| `role` | `FARMER` nông dân, `PARTNER` đối tác, `PILOT` phi công của doanh nghiệp, `ADMIN` quản lý |
| `status` | `ACTIVE` đang hoạt động, `LOCKED` đã khóa, `PENDING` chờ kích hoạt |
| `kycStatus` | `UNSUBMITTED`, `RETRY_REQUIRED`, `PENDING`, `APPROVED`, `REJECTED` |

## 1. Danh sách

`GET /api/v1/admin/accounts?role=FARMER&status=ACTIVE&search=0901&page=0&size=20`

Mọi tham số đều tùy chọn. Bỏ `role` hoặc `status` để lấy tất cả. `search` tìm theo tên, email, số điện thoại. `page` bắt đầu từ 0, `size` tối đa 100. Tài khoản mới nhất đứng đầu.

```json
{
  "items": [
    {
      "id": "...",
      "fullName": "Nguyễn Văn A",
      "phone": "+84901234567",
      "email": null,
      "role": "FARMER",
      "status": "ACTIVE",
      "kycStatus": "APPROVED",
      "createdAt": "2026-12-20T00:00:00Z"
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

`fullName`, `phone`, `email` có thể là `null`.

## 2. Chi tiết

`GET /api/v1/admin/accounts/{id}` trả các trường ở trên và thêm:

| Trường | Ý nghĩa |
|---|---|
| `province`, `addressText` | Địa chỉ, có thể `null` |
| `updatedAt` | Lần sửa gần nhất |
| `version` | Gửi lại khi đổi role |
| `assignableRoles` | Các role được phép chuyển sang, ví dụ `["ADMIN"]` |

Ô chọn role chỉ hiện các giá trị trong `assignableRoles`. Danh sách rỗng thì ẩn nút đổi role, ví dụ khi mở tài khoản của chính mình.

## 3. Đổi role

```http
PATCH /api/v1/admin/accounts/{id}/role
Content-Type: application/json

{ "role": "ADMIN", "reason": "Nhân viên mới", "version": 3 }
```

`reason` tùy chọn, tối đa 1000 ký tự. Thành công trả `200` với chi tiết mới, dùng luôn để cập nhật màn hình. Role mới có hiệu lực ngay ở request tiếp theo của người đó. Mỗi lần đổi được ghi vào `audit_logs` với `action = USER_ROLE_CHANGED`.

Web nên hỏi xác nhận trước khi gửi, nhất là khi cấp hoặc bỏ quyền `ADMIN`.

| HTTP | `code` | Web nên làm |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Thiếu `role` hoặc `version` |
| 403 | `NOT_ADMIN` | Người thao tác vừa mất quyền quản lý, cho đăng xuất |
| 404 | `USER_NOT_FOUND` | Báo tài khoản không tồn tại |
| 409 | `ACCOUNT_CHANGED` | Tải lại chi tiết rồi cho chọn lại |
| 409 | `CANNOT_CHANGE_OWN_ROLE` | Không được tự đổi role của mình |
| 409 | `PARTNER_PROFILE_REQUIRED` | Người này chưa có hồ sơ đối tác được duyệt. Duyệt hồ sơ ở trang duyệt đối tác thì role tự thành `PARTNER` |
| 409 | `ROLE_NOT_ASSIGNABLE` | Không gán trực tiếp `PILOT`, vì phi công phải thuộc một doanh nghiệp |
| 409 | `ACCOUNT_NOT_ACTIVE` | Phải mở khóa trước khi cấp quyền `ADMIN` |

Với lỗi 403, 404 và 409, có thể hiện thẳng `message` tiếng Việt trong phản hồi, trừ `USER_NOT_FOUND`.

## 4. Khóa, mở khóa

```http
PATCH /api/v1/admin/users/{id}/status
Content-Type: application/json

{ "status": "LOCKED" }
```

Dùng `LOCKED` để khóa, `ACTIVE` để mở. Đây là API có sẵn, trả về cấu trúc khác, nên sau khi gọi hãy tải lại chi tiết ở mục 2 để lấy `version` mới. Tài khoản `ADMIN` không khóa được ở đây (`409 ADMIN_ACCOUNT_PROTECTED`): bỏ quyền `ADMIN` trước rồi khóa.

## 5. Lưu ý

- Web đăng nhập bằng email, nên người được cấp `ADMIN` phải là tài khoản đăng nhập app bằng email.
- Bỏ quyền `ADMIN` của số nằm trong `BOOTSTRAP_ADMIN_PHONE` chỉ có tác dụng đến lần khởi động lại backend. Muốn bỏ hẳn thì xóa số đó khỏi biến môi trường.
- Chuyển một `PILOT` sang role khác sẽ gỡ người đó khỏi doanh nghiệp.
- Chuyển một `PARTNER` sang role khác vẫn giữ hồ sơ đối tác. Có thể chuyển lại `PARTNER` sau.
