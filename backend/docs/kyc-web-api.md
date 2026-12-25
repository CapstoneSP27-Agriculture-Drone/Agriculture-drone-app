# API duyệt hồ sơ KYC cho Web quản trị

Tài liệu này đủ để làm giao diện duyệt KYC mà không cần xem code backend. Người dùng là nhân viên quản lý, tài khoản có role `ADMIN`.

## 1. Danh sách API

| # | Việc | Method | Đường dẫn |
|---|---|---|---|
| 1 | Lấy tài khoản đang đăng nhập (kiểm tra role) | `GET` | `/api/v1/users/me` |
| 2 | Danh sách hồ sơ, lọc và tìm kiếm | `GET` | `/api/v1/admin/kyc-submissions` |
| 3 | Chi tiết một hồ sơ | `GET` | `/api/v1/admin/kyc-submissions/{userId}` |
| 4 | Lấy link tạm để xem ảnh giấy tờ | `GET` | `/api/v1/uploads/kyc/signed-url` |
| 5 | Duyệt hoặc từ chối | `POST` | `/api/v1/admin/kyc-submissions/{userId}/review` |

Không dùng `GET /api/v1/admin/kyc` và `POST /api/v1/admin/users/{id}/kyc-review`. Đây là API cũ, thiếu các bước kiểm tra an toàn.

## 2. Quy ước chung

- **Địa chỉ gốc:** chạy local là `http://localhost:8080`. Nên để trong biến môi trường.
- **Xác thực:** mọi request gửi `Authorization: Bearer <access_token>`, là access token của Supabase Auth.
- **Dữ liệu trả về:** trả thẳng đối tượng JSON, không bọc trong `{ data: ... }`.
- **Thời gian:** ISO 8601, giờ UTC, ví dụ `2026-12-25T03:00:00Z`. Web tự đổi sang giờ Việt Nam.
- **Request body:** chỉ gửi đúng các trường được mô tả. Trường lạ sẽ bị trả lỗi 400.
- **CORS:** backend mặc định chỉ cho `http://localhost:*` và `http://127.0.0.1:*`. Khi deploy, cần thêm domain Web vào biến `CORS_ALLOWED_ORIGINS` của backend. Header được phép là `Authorization` và `Content-Type`.

### Đăng nhập

Backend không có API đăng nhập. Web đăng nhập trực tiếp với Supabase, dùng cùng project với backend (cần Supabase URL và anon key, **không** dùng service role key). Ví dụ với email OTP:

```ts
await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
await supabase.auth.verifyOtp({ email, token, type: 'email' });
const { data } = await supabase.auth.getSession(); // data.session?.access_token
```

Sau khi đăng nhập, gọi API 1. Nếu `role` khác `ADMIN` thì báo không có quyền và đăng xuất. Tài khoản đăng nhập lần đầu thường có role `FARMER`, nên quyền `ADMIN` phải được gán trước trong DB.

## 3. Chi tiết từng API

### API 1: Tài khoản đang đăng nhập

```http
GET /api/v1/users/me
```

Phản hồi `200` có nhiều trường, Web chỉ cần các trường sau:

```json
{
  "id": "7b1f0c52-5a0e-4a8e-9a55-0d3c0a5b1e11",
  "fullName": "Nguyễn Quản Lý",
  "email": "admin@example.com",
  "role": "ADMIN",
  "status": "ACTIVE"
}
```

### API 2: Danh sách hồ sơ

```http
GET /api/v1/admin/kyc-submissions?status=PENDING&search=0901&page=0&size=20
```

| Tham số | Bắt buộc | Mặc định | Mô tả |
|---|---|---|---|
| `status` | Không | `PENDING` | `PENDING`, `APPROVED` hoặc `REJECTED`. Gửi `UNSUBMITTED` sẽ bị lỗi 400 |
| `search` | Không | | Một phần số điện thoại, email hoặc số CCCD, tối đa 100 ký tự. Số điện thoại nhập `09...` hoặc `+849...` đều được. Nhớ encode URL, dấu `+` thành `%2B` |
| `page` | Không | `0` | Bắt đầu từ 0 |
| `size` | Không | `20` | Từ 1 đến 100 |

Phản hồi `200`:

```json
{
  "items": [
    {
      "userId": "3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10",
      "role": "FARMER",
      "fullName": "Lê Văn B",
      "phone": "+84901234567",
      "email": "levanb@example.com",
      "idNumber": "092098001234",
      "kycStatus": "PENDING",
      "updatedAt": "2026-12-25T03:00:00Z",
      "reviewedAt": null
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

- `role` cho biết người nộp là nông dân (`FARMER`), đối tác (`PARTNER`) hay phi công (`PILOT`). Người muốn làm đối tác nộp KYC khi còn là `FARMER`.
- Giấy phép bay và drone của đối tác là một hồ sơ riêng, xem `partner-web-api.md`.
- Tìm kiếm chỉ áp dụng trong trạng thái đang lọc.
- Hồ sơ `PENDING` xếp cũ nhất trước. Hồ sơ đã xử lý xếp mới duyệt nhất trước.
- `phone` thường là `null` vì người dùng mobile đăng nhập bằng email.
- `updatedAt` là lần cập nhật tài khoản gần nhất, không phải thời điểm nộp KYC. Nên ghi nhãn "Cập nhật lúc".

Lỗi riêng: `400 INVALID_KYC_STATUS`.

### API 3: Chi tiết hồ sơ

```http
GET /api/v1/admin/kyc-submissions/{userId}
```

Phản hồi `200`:

```json
{
  "userId": "3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10",
  "role": "FARMER",
  "fullName": "Lê Văn B",
  "phone": "+84901234567",
  "email": "levanb@example.com",
  "idNumber": "092098001234",
  "kycStatus": "PENDING",
  "idFrontKey": "kyc/3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10/0c7e2d8a-54c1-4f0e-9d0b-2f6b1a7c3e01.jpg",
  "idBackKey": "kyc/3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10/1d8f3e9b-65d2-4a1f-8e1c-3a7c2b8d4f02.jpg",
  "selfieKey": "kyc/3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10/2e9a4f0c-76e3-4b2a-9f2d-4b8d3c9e5a03.jpg",
  "reviewNote": null,
  "reviewedById": null,
  "reviewedByName": null,
  "reviewedAt": null,
  "updatedAt": "2026-12-25T03:00:00Z",
  "version": 3
}
```

- `idFrontKey`, `idBackKey`, `selfieKey` là khóa lưu trữ, **không phải URL**. Dùng API 4 để đổi thành link ảnh.
- `version` phải giữ lại để gửi kèm ở API 5.
- `reviewNote` là lý do từ chối hoặc ghi chú khi duyệt.

Lỗi riêng: `404 USER_NOT_FOUND`, `409 KYC_NOT_SUBMITTED`.

### API 4: Link xem ảnh

Gọi một lần cho mỗi ảnh. Khóa ảnh cần được encode URL.

```http
GET /api/v1/uploads/kyc/signed-url?key=kyc%2F3f0c2a4e-...%2F0c7e2d8a-....jpg
```

Phản hồi `200`:

```json
{ "url": "https://<project>.supabase.co/storage/v1/object/sign/agridrone-kyc/kyc/...?token=..." }
```

- Link có hiệu lực 1 giờ và dùng trực tiếp trong `<img src>`. Hết hạn thì gọi lại API này.
- Đây là ảnh giấy tờ cá nhân: không lưu link vào `localStorage`, không ghi log.
- Ảnh có thể là JPG, PNG, WebP hoặc **HEIC**. Nhiều trình duyệt, gồm Chrome, không hiển thị được HEIC. Khi ảnh lỗi, hiện nút mở hoặc tải ảnh gốc.

Lỗi riêng: `403 FORBIDDEN_KYC_DOCUMENT`, `404 FILE_NOT_FOUND`, `502 STORAGE_FAILED`.

### API 5: Duyệt hoặc từ chối

```http
POST /api/v1/admin/kyc-submissions/{userId}/review
Content-Type: application/json
```

| Trường | Kiểu | Bắt buộc | Mô tả |
|---|---|---|---|
| `decision` | string | Có | `APPROVED` hoặc `REJECTED` |
| `reason` | string | Có khi từ chối | Tối đa 1000 ký tự. Người dùng sẽ nhận được lý do này |
| `version` | number | Có | Lấy từ API 3 của lần tải mà nhân viên đang xem |

Duyệt:

```json
{ "decision": "APPROVED", "version": 3 }
```

Từ chối:

```json
{ "decision": "REJECTED", "reason": "Ảnh mặt sau CCCD bị mờ", "version": 3 }
```

Phản hồi `200` là chi tiết hồ sơ sau khi xử lý, cùng cấu trúc với API 3. Backend tự ghi `AuditLog` và tạo thông báo, Web không cần gọi thêm.

Lỗi riêng:

| HTTP | `code` | Khi nào | Web nên làm |
|---|---|---|---|
| 400 | `REJECTION_REASON_REQUIRED` | Từ chối mà không có lý do | Báo lỗi tại ô lý do |
| 404 | `USER_NOT_FOUND` | Không tìm thấy người dùng | Quay lại danh sách |
| 409 | `KYC_NOT_SUBMITTED` | Người dùng chưa nộp KYC | Quay lại danh sách |
| 409 | `KYC_ALREADY_REVIEWED` | Hồ sơ đã được duyệt hoặc từ chối | Tải lại hồ sơ, ẩn nút duyệt |
| 409 | `KYC_SUBMISSION_CHANGED` | Hồ sơ đã thay đổi sau khi nhân viên mở | Tải lại hồ sơ và ảnh, yêu cầu đối chiếu lại. **Không tự gửi lại** |

## 4. Cấu trúc lỗi chung

```json
{
  "timestamp": "2026-12-25T03:00:00Z",
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Please check the submitted fields.",
  "path": "/api/v1/admin/kyc-submissions/3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10/review",
  "fieldErrors": { "version": "must not be null" }
}
```

- Xử lý theo `code`, không theo `message`. Một số `message` là tiếng Anh, nên Web tự đặt câu thông báo tiếng Việt.
- `fieldErrors` là object dạng `{ tênTrường: thôngBáo }`, không phải mảng. Không có lỗi theo trường thì là `{}`.

| HTTP | `code` | Web nên làm |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Hiện lỗi theo `fieldErrors` |
| 400 | `INVALID_REQUEST` | Báo dữ liệu không hợp lệ |
| 401 | `UNAUTHORIZED` | Làm mới phiên Supabase rồi thử lại một lần, vẫn lỗi thì về trang đăng nhập |
| 403 | `FORBIDDEN` | Báo tài khoản không có quyền quản trị |
| 409 | `CONCURRENT_UPDATE` | Tải lại dữ liệu |
| 500 | `INTERNAL_ERROR` | Báo lỗi hệ thống, cho thử lại |

## 5. Code TypeScript dùng ngay

```ts
export type KycStatus = 'UNSUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type KycFilter = Exclude<KycStatus, 'UNSUBMITTED'>;

export interface PageResponse<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface KycSubmissionRow {
  userId: string;
  role: 'FARMER' | 'PARTNER' | 'PILOT' | 'ADMIN';
  fullName: string | null;
  phone: string | null;
  email: string | null;
  idNumber: string | null;
  kycStatus: KycStatus;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface KycSubmissionDetail extends KycSubmissionRow {
  idFrontKey: string | null;
  idBackKey: string | null;
  selfieKey: string | null;
  reviewNote: string | null;
  reviewedById: string | null;
  reviewedByName: string | null;
  version: number;
}

export type KycReviewRequest =
  | { decision: 'APPROVED'; reason?: string; version: number }
  | { decision: 'REJECTED'; reason: string; version: number };

export interface CurrentUser {
  id: string;
  fullName: string | null;
  email: string | null;
  role: 'FARMER' | 'PARTNER' | 'PILOT' | 'ADMIN';
  status: 'PENDING' | 'ACTIVE' | 'LOCKED';
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

export function createKycApi(baseUrl: string, getAccessToken: () => Promise<string | null>) {
  async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const token = await getAccessToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? res.statusText, err?.fieldErrors ?? {});
    }
    return (await res.json()) as T;
  }

  return {
    me: () => request<CurrentUser>('/users/me'),

    list: (params: { status?: KycFilter; search?: string; page?: number; size?: number } = {}) => {
      const query = new URLSearchParams({
        status: params.status ?? 'PENDING',
        page: String(params.page ?? 0),
        size: String(params.size ?? 20),
      });
      const search = params.search?.trim();
      if (search) query.set('search', search);
      return request<PageResponse<KycSubmissionRow>>(`/admin/kyc-submissions?${query}`);
    },

    detail: (userId: string) => request<KycSubmissionDetail>(`/admin/kyc-submissions/${userId}`),

    imageUrl: async (key: string) => {
      const { url } = await request<{ url: string }>(`/uploads/kyc/signed-url?${new URLSearchParams({ key })}`);
      return url;
    },

    review: (userId: string, body: KycReviewRequest) =>
      request<KycSubmissionDetail>(`/admin/kyc-submissions/${userId}/review`, { method: 'POST', body }),
  };
}
```

Khởi tạo:

```ts
const kycApi = createKycApi(API_URL, async () => {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
});
```

## 6. Yêu cầu màn hình

### Màn hình danh sách

- [ ] Bộ lọc trạng thái: Chờ duyệt (mặc định), Đã duyệt, Từ chối
- [ ] Ô tìm kiếm theo số điện thoại, email hoặc CCCD, chờ khoảng 300–500 ms sau khi ngừng gõ mới gọi API
- [ ] Đổi bộ lọc hoặc từ khóa thì quay về `page=0`
- [ ] Bảng: họ tên, vai trò, số điện thoại, email, số CCCD, trạng thái, cập nhật lúc
- [ ] Phân trang theo `totalPages`
- [ ] Có trạng thái đang tải, lỗi và trống ("Không có hồ sơ phù hợp")
- [ ] Bấm một dòng để mở chi tiết

### Màn hình chi tiết

- [ ] Thông tin người dùng và 3 ảnh: mặt trước, mặt sau, chân dung; phóng to được
- [ ] Các mục cần đối chiếu: ảnh rõ; họ tên khớp; số CCCD khớp; khuôn mặt khớp; CCCD còn hạn
- [ ] Nút **Duyệt** và **Từ chối** chỉ hiện khi `kycStatus` là `PENDING`
- [ ] Duyệt: hỏi xác nhận trước khi gửi
- [ ] Từ chối: mở hộp thoại nhập lý do, bắt buộc, tối đa 1000 ký tự
- [ ] Khóa nút trong lúc gửi để tránh bấm hai lần
- [ ] Thành công: báo kết quả, quay lại danh sách và tải lại
- [ ] Lỗi 409: xử lý theo bảng ở API 5
- [ ] Hồ sơ đã xử lý: hiện người duyệt, thời điểm duyệt và ghi chú

## 7. Trình tự gọi API

```mermaid
sequenceDiagram
    actor NV as Nhân viên
    participant W as Web
    participant S as Supabase
    participant B as Backend
    NV->>W: Đăng nhập
    W->>S: Xác thực email OTP
    S-->>W: access_token
    W->>B: GET /users/me
    B-->>W: role = ADMIN
    W->>B: GET /admin/kyc-submissions?status=PENDING
    B-->>W: Danh sách hồ sơ
    NV->>W: Mở một hồ sơ
    W->>B: GET /admin/kyc-submissions/{userId}
    B-->>W: Chi tiết, 3 khóa ảnh, version
    loop Mỗi ảnh
        W->>B: GET /uploads/kyc/signed-url?key=...
        B-->>W: url (hiệu lực 1 giờ)
    end
    NV->>W: Đối chiếu, chọn Duyệt hoặc Từ chối
    W->>B: POST /admin/kyc-submissions/{userId}/review
    alt Thành công
        B-->>W: 200, trạng thái mới
        W->>NV: Báo thành công, về danh sách
    else Hồ sơ đã thay đổi hoặc đã xử lý
        B-->>W: 409
        W->>NV: Tải lại để xem lại
    end
```
