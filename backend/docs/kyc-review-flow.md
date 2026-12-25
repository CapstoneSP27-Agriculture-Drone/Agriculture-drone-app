# Luồng xét duyệt hồ sơ KYC trên Web

**Epic:** EPIC 1: Identity & Access Management
**Phạm vi:** WEB / BE
**Người thực hiện:** Nhân viên quản lý (role `ADMIN`)

| Chức năng | Mô tả |
|---|---|
| Get List of Pending KYC Submissions | Xem danh sách hồ sơ KYC đang chờ duyệt, lọc theo trạng thái và tìm theo số điện thoại |
| Approve or Reject KYC Submission | Đối chiếu ảnh giấy tờ để duyệt hoặc từ chối (bắt buộc nhập lý do khi từ chối), ghi nhận `AuditLog` |

**Hiện trạng:** backend đã có đủ API cho luồng này. Giao diện Web nằm ở repo riêng. Những điểm còn lại nằm ở [mục 6](#6-việc-còn-lại).

Mọi API đều cần header `Authorization: Bearer <access token Supabase>` của tài khoản `ADMIN`.

## 1. Điều kiện đầu vào

- Người dùng đã nộp KYC trên mobile: họ tên, số CCCD/CMND (9–12 chữ số), ảnh mặt trước, ảnh mặt sau và ảnh chân dung.
- Hồ sơ đang ở trạng thái `PENDING`.
- Nhân viên đã đăng nhập bằng tài khoản `ADMIN`.

## 2. Trạng thái hồ sơ

```mermaid
stateDiagram-v2
    [*] --> UNSUBMITTED
    UNSUBMITTED --> PENDING: Người dùng nộp hồ sơ
    PENDING --> APPROVED: Nhân viên duyệt
    PENDING --> REJECTED: Nhân viên từ chối
    REJECTED --> PENDING: Người dùng nộp lại
```

| Trạng thái | Ý nghĩa |
|---|---|
| `UNSUBMITTED` | Chưa nộp hồ sơ |
| `PENDING` | Đã nộp, đang chờ duyệt |
| `APPROVED` | Đã duyệt |
| `REJECTED` | Bị từ chối, có kèm lý do |

Sơ đồ trên là luồng mong muốn. API cũ và API nộp hồ sơ còn cho phép một số chuyển trạng thái khác, xem mục 6.

## 3. Chức năng 1: Xem danh sách hồ sơ chờ duyệt

1. Nhân viên đăng nhập Web và mở trang "Duyệt KYC". Tài khoản không phải `ADMIN` bị từ chối (403).
2. Web mặc định lọc **Chờ duyệt** và gọi:

   ```http
   GET /api/v1/admin/kyc-submissions?status=PENDING&search=0901&page=0&size=20
   ```

3. Backend trả danh sách có phân trang: `items`, `page`, `size`, `totalElements`, `totalPages`. Mỗi trang tối đa 100 hồ sơ.

   | Tham số | Mặc định | Ghi chú |
   |---|---|---|
   | `status` | `PENDING` | `PENDING`, `APPROVED` hoặc `REJECTED` |
   | `search` | (trống) | Một phần số điện thoại, email hoặc số CCCD. Số điện thoại nhập dạng `09...` hoặc `+849...` đều được |
   | `page`, `size` | `0`, `20` | |

   Mỗi phần tử trong `items` gồm `userId`, `fullName`, `phone`, `email`, `idNumber`, `kycStatus`, `updatedAt`, `reviewedAt`.
   Hồ sơ `PENDING` xếp cũ nhất trước, hồ sơ đã xử lý xếp mới duyệt nhất trước.
4. Web hiển thị họ tên, số điện thoại, số CCCD và trạng thái.
5. Nhân viên có thể đổi bộ lọc (Chờ duyệt, Đã duyệt, Từ chối) hoặc tìm theo số điện thoại, email, số CCCD.
6. Nếu không có kết quả, Web hiện "Không có hồ sơ phù hợp".
7. Nhân viên chọn một hồ sơ để chuyển sang chức năng 2.

## 4. Chức năng 2: Duyệt hoặc từ chối hồ sơ

### Bước 1: Mở chi tiết hồ sơ

```http
GET /api/v1/admin/kyc-submissions/{userId}
```

Phản hồi có thông tin người dùng, khóa của 3 ảnh (`idFrontKey`, `idBackKey`, `selfieKey`), kết quả duyệt gần nhất và `version`. Web giữ lại `version` để gửi kèm ở bước 4.

### Bước 2: Tải ảnh giấy tờ

Ảnh nằm trong kho riêng tư, nên Web xin link tạm cho từng ảnh. Mỗi link có hiệu lực 1 giờ.

```http
GET /api/v1/uploads/kyc/signed-url?key={idFrontKey}
```

Link nằm trong trường `url` của phản hồi.

### Bước 3: Đối chiếu

- [ ] Ảnh rõ, không bị che hoặc chỉnh sửa
- [ ] Họ tên khớp với giấy tờ
- [ ] Số CCCD khớp với giấy tờ
- [ ] Khuôn mặt trong ảnh chân dung khớp với ảnh trên CCCD
- [ ] CCCD còn hạn

### Bước 4: Ra quyết định

```http
POST /api/v1/admin/kyc-submissions/{userId}/review
```

| | Duyệt | Từ chối |
|---|---|---|
| `decision` | `APPROVED` | `REJECTED` |
| `reason` (tối đa 1000 ký tự) | Không bắt buộc | **Bắt buộc** |
| `version` | **Bắt buộc**, lấy từ bước 1 | **Bắt buộc**, lấy từ bước 1 |
| Trạng thái mới | `APPROVED` | `REJECTED` |
| Hành động trong `AuditLog` | `USER_KYC_APPROVED` | `USER_KYC_REJECTED` |
| Loại thông báo | `KYC_APPROVED` | `KYC_REJECTED` |

Ví dụ từ chối:

```json
{
  "decision": "REJECTED",
  "reason": "Ảnh mặt sau CCCD bị mờ",
  "version": 3
}
```

Phản hồi thành công là chi tiết hồ sơ sau khi xử lý, cùng dạng với bước 1.

### Bước 5: Backend xử lý

Tất cả chạy trong một transaction. Nếu một bước lỗi, toàn bộ thay đổi bị hủy.

1. Khóa bản ghi người dùng.
2. Kiểm tra hồ sơ đang `PENDING` và `version` còn khớp.
3. Nếu từ chối, kiểm tra đã có lý do.
4. Cập nhật trạng thái, người duyệt, thời điểm duyệt và ghi chú.
5. Ghi `AuditLog`: người duyệt, hồ sơ, trạng thái cũ và mới, lý do, IP, thời gian.
6. Tạo thông báo cho người dùng trong DB *(chưa có API đọc thông báo và chưa gửi push)*.

### Bước 6: Kết quả

- **Web:** báo thành công và quay lại danh sách. Hồ sơ không còn trong mục Chờ duyệt.
- **Người dùng được duyệt:** có thể đăng ký hồ sơ bay của đối tác.
- **Người dùng bị từ chối:** xem lý do, sửa và nộp lại. Hồ sơ trở về `PENDING`.

## 5. Các trường hợp lỗi

| Trường hợp | HTTP | Mã lỗi |
|---|---|---|
| Chưa đăng nhập hoặc token không hợp lệ | 401 | `UNAUTHORIZED` |
| Không có quyền `ADMIN` | 403 | `FORBIDDEN` |
| Tham số hoặc dữ liệu gửi lên không hợp lệ | 400 | `INVALID_REQUEST`, `VALIDATION_ERROR` |
| Lọc theo `UNSUBMITTED` | 400 | `INVALID_KYC_STATUS` |
| Không tìm thấy người dùng | 404 | `USER_NOT_FOUND` |
| Người dùng chưa nộp KYC | 409 | `KYC_NOT_SUBMITTED` |
| Hồ sơ đã được duyệt hoặc từ chối | 409 | `KYC_ALREADY_REVIEWED` |
| Hồ sơ đã thay đổi sau khi nhân viên mở | 409 | `KYC_SUBMISSION_CHANGED` |
| Từ chối nhưng không nhập lý do | 400 | `REJECTION_REASON_REQUIRED` |
| Không có quyền xem ảnh KYC | 403 | `FORBIDDEN_KYC_DOCUMENT` |

Khi gặp hai mã 409 `KYC_ALREADY_REVIEWED` và `KYC_SUBMISSION_CHANGED`, Web cần tải lại hồ sơ để nhân viên xem lại.

## 6. Việc còn lại

| # | Phần | Hiện trạng | Đề xuất |
|---|---|---|---|
| 1 | WEB | Giao diện nằm ở repo riêng | Làm trang danh sách và trang chi tiết theo các API trên |
| 2 | Cấu hình | CORS mặc định chỉ cho `localhost` và `127.0.0.1` | Khi deploy, thêm domain của Web vào biến `CORS_ALLOWED_ORIGINS` |
| 3 | BE | API cũ `GET /admin/kyc` và `POST /admin/users/{id}/kyc-review` vẫn hoạt động. API duyệt cũ không kiểm tra `PENDING` và `version` | Web chỉ dùng API mới; gỡ API cũ khi không còn nơi nào gọi |
| 4 | BE | Người đã được duyệt vẫn nộp lại được, hồ sơ trở về `PENDING` | Thống nhất có cho phép hay không |
| 5 | BE / Mobile | Nhiều tài khoản có thể không có số điện thoại vì mobile đăng nhập bằng email | Thu thập số điện thoại; tạm thời tìm theo email hoặc CCCD |
| 6 | BE | Chưa lưu riêng thời điểm nộp. Thứ tự hàng chờ dựa vào `updatedAt`, nên người dùng sửa hồ sơ cá nhân sẽ bị đẩy xuống cuối | Thêm cột thời điểm nộp KYC |

## 7. Mã nguồn liên quan

- [AdminKycController.java](../src/main/java/com/droneapp/module/admin/controller/AdminKycController.java): API danh sách, chi tiết và xét duyệt
- [AdminKycService.java](../src/main/java/com/droneapp/module/admin/service/AdminKycService.java): tìm kiếm, kiểm tra trạng thái và phiên bản
- [AdminKycDtos.java](../src/main/java/com/droneapp/module/admin/dto/AdminKycDtos.java): dữ liệu gửi và nhận
- [KycSubmissionRepository.java](../src/main/java/com/droneapp/module/iam/repository/KycSubmissionRepository.java): truy vấn hàng chờ
- [AdminUserService.java](../src/main/java/com/droneapp/module/admin/service/AdminUserService.java): đổi trạng thái, ghi `AuditLog` và thông báo (dùng lại)
- [UploadController.java](../src/main/java/com/droneapp/shared/storage/UploadController.java): link tạm để xem ảnh
- [AdminKycReviewFlowTest.java](../src/test/java/com/droneapp/flow/AdminKycReviewFlowTest.java): test toàn luồng, cần Docker
