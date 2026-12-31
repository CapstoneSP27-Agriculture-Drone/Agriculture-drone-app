# API duyệt hồ sơ đối tác cho Web quản trị

**Phiên bản 0.2 (31/12/2026):** thêm API 6 duyệt riêng giấy phép mới, trả đủ giấy phép điều khiển và giấy phép bay. Bản trước tính là 0.1.

Bổ sung cho `kyc-web-api.md`. Đăng nhập, header, cấu trúc lỗi chung và cách xem ảnh giữ nguyên như tài liệu đó. Mọi API cần tài khoản role `ADMIN`.

## 1. Hồ sơ đối tác khác hồ sơ KYC thế nào

| | Hồ sơ KYC | Hồ sơ đối tác |
|---|---|---|
| Ai nộp | Mọi người dùng | Người muốn cung cấp dịch vụ drone |
| Nội dung | CCCD, ảnh chân dung | Khu vực phục vụ, giấy phép bay, các drone |
| API | `/admin/kyc-submissions` | `/admin/partner-submissions` |

Thứ tự: **duyệt KYC → người dùng nộp hồ sơ đối tác → duyệt hồ sơ đối tác → duyệt từng drone**. Đối tác chỉ đủ điều kiện nhận đơn khi hồ sơ đã duyệt và có ít nhất một drone đã duyệt.

## 2. Danh sách API

| # | Việc | Method | Đường dẫn |
|---|---|---|---|
| 1 | Danh sách hồ sơ đối tác | `GET` | `/api/v1/admin/partner-submissions` |
| 2 | Chi tiết, gồm giấy phép và drone | `GET` | `/api/v1/admin/partner-submissions/{partnerId}` |
| 3 | Duyệt hoặc từ chối hồ sơ đối tác | `POST` | `/api/v1/admin/partner-submissions/{partnerId}/review` |
| 4 | Duyệt hoặc từ chối một drone | `POST` | `/api/v1/admin/partner-submissions/{partnerId}/drones/{droneId}/review` |
| 5 | Link tạm để xem ảnh giấy tờ | `GET` | `/api/v1/uploads/kyc/signed-url?key=...` |
| 6 | Duyệt hoặc từ chối riêng một giấy phép mới | `POST` | `/api/v1/admin/partner-submissions/{partnerId}/documents/{documentId}/review` |

Không dùng các API cũ `/admin/partners/...` và `/admin/drones/{id}/review`, vì chúng thiếu bước kiểm tra trạng thái và `version`.

## 3. Chi tiết từng API

### API 1: Danh sách

```http
GET /api/v1/admin/partner-submissions?status=PENDING&search=0901&page=0&size=20
```

| Tham số | Mặc định | Mô tả |
|---|---|---|
| `status` | `PENDING` | `PENDING`, `APPROVED` hoặc `REJECTED` |
| `search` | | Tên đối tác, số điện thoại, email hoặc số giấy phép, tối đa 100 ký tự |
| `page`, `size` | `0`, `20` | `size` từ 1 đến 100 |

```json
{
  "items": [
    {
      "partnerId": "3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10",
      "displayName": "Đội bay Miền Tây",
      "partnerType": "INDIVIDUAL",
      "contactPhone": "0901234567",
      "email": "doibay@example.com",
      "province": "Cần Thơ",
      "kycStatus": "APPROVED",
      "verificationStatus": "PENDING",
      "operationalStatus": "ACTIVE",
      "droneCount": 1,
      "pendingDroneCount": 1,
      "hasPendingPaper": true,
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

- Lọc `PENDING` trả về **mọi việc đang chờ**: hồ sơ chưa duyệt, và cả đối tác **đã duyệt nhưng có drone hoặc giấy phép mới chờ duyệt**. Dòng thuộc loại thứ hai có `verificationStatus` là `APPROVED`, kèm `pendingDroneCount` lớn hơn 0 hoặc `hasPendingPaper` là `true`.
- Danh sách chờ xếp cũ nhất trước, danh sách đã xử lý xếp mới duyệt nhất trước.

### API 2: Chi tiết

```http
GET /api/v1/admin/partner-submissions/{partnerId}
```

```json
{
  "partnerId": "3f0c2a4e-1b77-4a53-8a43-6f0f5d7f9a10",
  "displayName": "Đội bay Miền Tây",
  "partnerType": "INDIVIDUAL",
  "fullName": "Lê Văn B",
  "contactPhone": "0901234567",
  "email": "doibay@example.com",
  "dateOfBirth": "1995-04-20",
  "dateOfBirthFromIdCard": true,
  "province": "Cần Thơ",
  "addressText": "Ninh Kiều",
  "baseLat": 10.03,
  "baseLng": 105.78,
  "serviceRadiusKm": 20.00,
  "serviceAreaGeojson": null,
  "kycStatus": "APPROVED",
  "verificationStatus": "PENDING",
  "operationalStatus": "ACTIVE",
  "reviewNote": null,
  "reviewedById": null,
  "reviewedByName": null,
  "reviewedAt": null,
  "updatedAt": "2026-12-25T03:00:00Z",
  "version": 2,
  "license": {
    "documentId": "a1d5c0de-0000-4000-8000-000000000001",
    "documentNo": "GP-12345",
    "licenseClass": "EQUIPMENT_CONTROL",
    "issuingAuthority": "Cục Tác chiến",
    "issuedDate": "2025-01-10",
    "expiryDate": "2028-01-10",
    "storageKey": "kyc/3f0c2a4e-.../....jpg",
    "reviewStatus": "PENDING",
    "reviewNote": null,
    "expiringSoon": false,
    "expired": false,
    "daysUntilExpiry": 1111
  },
  "flightPermit": null,
  "licenseUpdate": null,
  "flightPermitUpdate": null,
  "drones": [
    {
      "version": 0,
      "info": {
        "id": "b2e6d1ef-0000-4000-8000-000000000002",
        "brand": "DJI",
        "modelName": "Agras T40",
        "serialNumber": "SN-001",
        "registrationNo": "VN-UAV-001",
        "registrationExpiryDate": "2028-06-01",
        "registrationDocKey": "kyc/3f0c2a4e-.../....jpg",
        "nickname": null,
        "maxTakeoffWeightKg": 90.00,
        "tankCapacityL": 40.00,
        "swathWidthM": 9.00,
        "productivityHaPerHour": 16.00,
        "imageUrl": "https://<project>.supabase.co/storage/v1/object/public/...",
        "status": "ACTIVE",
        "reviewStatus": "PENDING",
        "stateLabel": "SUBMITTED",
        "reviewNote": null,
        "reviewedAt": null,
        "expiringSoon": false,
        "expired": false,
        "daysUntilExpiry": 1254,
        "createdAt": "2026-12-24T03:00:00Z",
        "updatedAt": "2026-12-24T03:00:00Z"
      }
    }
  ]
}
```

- **Có hai loại `version`:** `version` ngoài cùng dùng khi duyệt hồ sơ, `drones[].version` dùng khi duyệt drone đó.
- `license.storageKey` và `info.registrationDocKey` là khóa ảnh riêng tư, phải qua API 5 để lấy link. `info.imageUrl` là ảnh công khai, dùng trực tiếp.
- `license` có thể là `null`, `drones` có thể rỗng.
- `license` là giấy phép điều khiển **đang dùng**, `flightPermit` là giấy phép bay (không bắt buộc). `licenseUpdate`, `flightPermitUpdate` là giấy mới gửi thay giấy đang dùng, `reviewStatus` là `PENDING` hoặc `REJECTED`; `null` khi không có.
- `dateOfBirthFromIdCard` là `false` khi ngày sinh không khớp hoặc không đọc được từ CCCD: người duyệt phải so với ảnh CCCD.
- `licenseClass`: `BASIC_UNDER_2KG` (drone dưới 2 kg) hoặc `EQUIPMENT_CONTROL` (mọi drone).
- `serviceAreaGeojson` là **chuỗi** GeoJSON Polygon/MultiPolygon, cần `JSON.parse` trước khi vẽ bản đồ.
- `daysUntilExpiry` là `-1` khi không có ngày hết hạn. Dùng `expired` để biết đã hết hạn hay chưa.

Lỗi riêng: `404 PARTNER_NOT_FOUND`.

### API 3 và 4: Duyệt hoặc từ chối

Hai API có cùng nội dung gửi:

```json
{ "decision": "APPROVED", "version": 2 }
```

```json
{ "decision": "REJECTED", "reason": "Ảnh giấy phép bị mờ", "version": 2 }
```

| Trường | Bắt buộc | Mô tả |
|---|---|---|
| `decision` | Có | `APPROVED` hoặc `REJECTED` |
| `reason` | Có khi từ chối | Tối đa 1000 ký tự, người dùng sẽ nhận được |
| `version` | Có | API 3 dùng `version` của hồ sơ, API 4 dùng `drones[].version` |

- Phản hồi `200` của cả hai là **toàn bộ chi tiết đối tác** sau khi xử lý, cùng cấu trúc với API 2.
- Duyệt hồ sơ đối tác sẽ duyệt luôn giấy phép điều khiển và giấy phép bay đang chờ, nhưng **không** duyệt drone. Từ chối hồ sơ thì giấy đã duyệt trước đó vẫn giữ nguyên.
- Nếu đối tác đang bị tạm ngưng (`operationalStatus` là `SUSPENDED`), duyệt hồ sơ sẽ mở lại hoạt động. Nên cảnh báo trước khi xác nhận.
- Backend tự ghi `AuditLog` và tạo thông báo.

| HTTP | `code` | Khi nào | Web nên làm |
|---|---|---|---|
| 400 | `REJECTION_REASON_REQUIRED` | Từ chối mà không có lý do | Báo lỗi tại ô lý do |
| 404 | `PARTNER_NOT_FOUND`, `DRONE_NOT_FOUND` | Không tìm thấy | Quay lại danh sách |
| 409 | `SUBMISSION_ALREADY_REVIEWED` | Đã được xử lý | Tải lại, ẩn nút duyệt |
| 409 | `SUBMISSION_CHANGED` | Đã thay đổi sau khi mở | Tải lại và đối chiếu lại. **Không tự gửi lại** |
| 409 | `KYC_NOT_APPROVED` | KYC của người này chưa được duyệt | Dẫn sang hồ sơ KYC |
| 409 | `PILOT_LICENSE_MISSING` | Chưa có giấy phép bay | Chỉ cho từ chối |
| 409 | `LICENSE_EXPIRED` | Giấy phép bay hết hạn | Chỉ cho từ chối |
| 409 | `SERVICE_AREA_MISSING` | Thiếu tọa độ khu vực phục vụ | Chỉ cho từ chối |
| 409 | `REGISTRATION_EXPIRED` | Giấy đăng ký drone hết hạn (API 4) | Chỉ cho từ chối |

### API 6: Duyệt riêng giấy phép mới

Dùng khi hồ sơ đã `APPROVED` và có giấy phép `PENDING` (`licenseUpdate`, `flightPermitUpdate`, hoặc `flightPermit` nộp lần đầu). Nội dung gửi và phản hồi giống API 3, `version` là của **hồ sơ**.

- Duyệt: giấy mới thay giấy cũ. Phi công đang bị ngưng vì giấy phép điều khiển hết hạn thì tự mở lại; bị quản trị viên khóa thì vẫn khóa.
- Từ chối: giấy cũ vẫn dùng, phi công nhận được lý do.

| HTTP | `code` | Khi nào | Web nên làm |
|---|---|---|---|
| 409 | `PROFILE_REVIEW_REQUIRED` | Hồ sơ đang chờ duyệt hoặc bị từ chối | Tải lại, duyệt cả hồ sơ |
| 409 | `LICENSE_CLASS_INSUFFICIENT` | Phi công có drone từ 2 kg trở lên, vượt hạng giấy phép mới (API 3 cũng trả lỗi này) | Chỉ cho từ chối |
| 409 | `SUBMISSION_ALREADY_REVIEWED`, `SUBMISSION_CHANGED`, `LICENSE_EXPIRED` | Như bảng trên | Như bảng trên |

## 4. Kiểu dữ liệu TypeScript

```ts
export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type OperationalStatus = 'ACTIVE' | 'LOWER_PRIORITY' | 'SUSPENDED';
export type PartnerType = 'INDIVIDUAL' | 'BUSINESS';
export type PartnerKycStatus = 'UNSUBMITTED' | ReviewStatus;

export interface PartnerSubmissionRow {
  partnerId: string;
  displayName: string;
  partnerType: PartnerType;
  contactPhone: string;
  email: string | null;
  province: string | null;
  kycStatus: PartnerKycStatus;
  verificationStatus: ReviewStatus;
  operationalStatus: OperationalStatus;
  droneCount: number;
  pendingDroneCount: number;
  hasPendingPaper: boolean;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface PartnerLicense {
  documentId: string;
  documentNo: string | null;
  licenseClass: 'BASIC_UNDER_2KG' | 'EQUIPMENT_CONTROL' | null;
  issuingAuthority: string | null;
  issuedDate: string | null;
  expiryDate: string | null;
  storageKey: string;
  reviewStatus: ReviewStatus | 'EXPIRED';
  reviewNote: string | null;
  expiringSoon: boolean;
  expired: boolean;
  daysUntilExpiry: number;
}

export type PartnerFlightPermit = Omit<PartnerLicense, 'licenseClass' | 'issuingAuthority' | 'issuedDate'>;

export interface PartnerDrone {
  id: string;
  brand: string;
  modelName: string;
  serialNumber: string;
  registrationNo: string | null;
  registrationExpiryDate: string | null;
  registrationDocKey: string | null;
  nickname: string | null;
  maxTakeoffWeightKg: number | null;
  tankCapacityL: number | null;
  swathWidthM: number | null;
  productivityHaPerHour: number | null;
  imageUrl: string | null;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE' | 'RETIRED';
  reviewStatus: ReviewStatus;
  stateLabel: string;
  reviewNote: string | null;
  reviewedAt: string | null;
  expiringSoon: boolean;
  expired: boolean;
  daysUntilExpiry: number;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerSubmissionDetail {
  partnerId: string;
  displayName: string;
  partnerType: PartnerType;
  fullName: string | null;
  contactPhone: string;
  email: string | null;
  dateOfBirth: string | null;
  dateOfBirthFromIdCard: boolean;
  province: string | null;
  addressText: string | null;
  baseLat: number | null;
  baseLng: number | null;
  serviceRadiusKm: number;
  serviceAreaGeojson: string | null;
  kycStatus: PartnerKycStatus;
  verificationStatus: ReviewStatus;
  operationalStatus: OperationalStatus;
  reviewNote: string | null;
  reviewedById: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  updatedAt: string;
  version: number;
  license: PartnerLicense | null;
  flightPermit: PartnerFlightPermit | null;
  licenseUpdate: PartnerLicense | null;
  flightPermitUpdate: PartnerFlightPermit | null;
  drones: { version: number; info: PartnerDrone }[];
}
```

Nội dung gửi khi duyệt giống `KycReviewRequest`, danh sách trả về giống `PageResponse<T>` trong `kyc-web-api.md`.

## 5. Yêu cầu màn hình

### Danh sách

- [ ] Hai tab: **Hồ sơ KYC** và **Hồ sơ đối tác**
- [ ] Tab đối tác có bộ lọc Chờ duyệt (mặc định), Đã duyệt, Từ chối, ô tìm kiếm và phân trang
- [ ] Bảng: tên đối tác, số điện thoại, tỉnh, trạng thái hồ sơ, số drone chờ duyệt, cập nhật lúc
- [ ] Đối tác đã duyệt nhưng còn drone chờ thì gắn nhãn "Có drone chờ duyệt"

### Chi tiết

- [ ] Thông tin đối tác, khu vực phục vụ và trạng thái KYC
- [ ] Giấy phép điều khiển và giấy phép bay, giấy mới đặt cạnh giấy đang dùng: số, hạng, ngày hết hạn, ảnh phóng to được, cảnh báo khi hết hạn hoặc sắp hết hạn
- [ ] Mục cần đối chiếu: ảnh rõ, tên và số giấy phép khớp, giấy phép còn hạn
- [ ] Nút Duyệt/Từ chối hồ sơ chỉ hiện khi `verificationStatus` là `PENDING`
- [ ] Mỗi drone có thông số, ảnh drone, ảnh giấy đăng ký
- [ ] Nút Duyệt/Từ chối của từng drone chỉ hiện khi `info.reviewStatus` là `PENDING`
- [ ] Từ chối thì bắt buộc nhập lý do, khóa nút trong lúc gửi
- [ ] Sau khi duyệt, thay toàn bộ dữ liệu màn hình bằng phản hồi mới để cập nhật các `version`
