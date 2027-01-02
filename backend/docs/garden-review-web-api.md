# API duyệt vườn cho web quản lý (BPMN M_Thêm Vườn, bước 8 đến 9.1)

Quản lý xem các vườn khách đã gửi, rồi duyệt hoặc từ chối.

| Việc | API |
|---|---|
| Danh sách vườn | `GET /admin/gardens` |
| Chi tiết một vườn | `GET /admin/gardens/{gardenId}` |
| Duyệt hoặc từ chối | `POST /admin/gardens/{gardenId}/review` |
| Xem ảnh vườn | `GET /admin/documents/view?key=...` |

## Cấu hình chung

- Địa chỉ gốc có đuôi `/api/v1`. Chạy trên máy: `VITE_API_URL=http://localhost:8080/api/v1`.
- Mọi API cần tài khoản có role `ADMIN` và header `Authorization: Bearer <access_token của Supabase>`.
- Body gửi lên là JSON. Gửi trường không có trong tài liệu này sẽ bị báo lỗi.
- Thời gian trả về theo UTC, dạng `2027-01-01T00:00:00Z`.

## 1. Danh sách vườn

`GET /admin/gardens?status=PENDING_REVIEW&page=0&size=100`

| Tham số | Bắt buộc | Giá trị |
|---|---|---|
| `status` | Không | `DRAFT`, `PENDING_REVIEW`, `APPROVED`, `REJECTED`. Bỏ trống là lấy tất cả |
| `page` | Không | Từ 0, mặc định 0 |
| `size` | Không | 1 đến 100, mặc định 20 |

Trả về `200`, vườn cập nhật gần nhất đứng trước:

```json
{
  "items": [],
  "page": 0,
  "size": 100,
  "totalElements": 0,
  "totalPages": 0
}
```

Mỗi phần tử của `items` có dạng như ở mục 2, gồm cả ảnh. Bỏ trống `status` thì có cả vườn `DRAFT` (khách chưa gửi hoặc đã rút về); web cần bỏ các vườn này khỏi danh sách.

## 2. Chi tiết một vườn

`GET /admin/gardens/{gardenId}` trả về `200`:

```json
{
  "id": "3f0c1c1e-0000-4000-8000-000000000001",
  "ownerId": "3f0c1c1e-0000-4000-8000-000000000002",
  "ownerName": "Nguyễn Văn A",
  "ownerPhone": "0900000000",
  "code": "V1",
  "name": "Vườn mít",
  "cropGroup": "OTHER",
  "cropType": "Mít Thái",
  "declaredAreaHa": 4.8,
  "measuredAreaHa": 4.85,
  "perimeterM": 880,
  "areaMismatchRatio": 0.01,
  "areaMismatchFlagged": false,
  "difficultTerrain": true,
  "obstacles": ["POWER_LINE", "TREE"],
  "obstacleNote": "Có ao cá phía sau",
  "province": "Cần Thơ",
  "addressText": "Ấp 1",
  "note": null,
  "polygonGeoJson": "{\"type\":\"Polygon\",\"coordinates\":[[[105.740,10.040],[105.742,10.040],[105.742,10.042],[105.740,10.042],[105.740,10.040]]]}",
  "centroidLat": 10.041,
  "centroidLng": 105.741,
  "status": "PENDING_REVIEW",
  "rejectionReason": null,
  "reviewedAt": null,
  "terrainNotice": null,
  "validPhotoCount": 2,
  "photos": [
    {
      "id": "3f0c1c1e-0000-4000-8000-000000000003",
      "storageKey": "...",
      "lat": 10.041,
      "lng": 105.741,
      "takenAt": "2027-01-01T00:00:00Z",
      "insidePolygon": true,
      "createdAt": "2027-01-01T00:00:00Z"
    }
  ],
  "createdAt": "2027-01-01T00:00:00Z",
  "updatedAt": "2027-01-01T00:00:00Z"
}
```

| Trường | Ý nghĩa |
|---|---|
| `cropType` | Tên cây khách ghi, có thể là chữ tự do như "Mít Thái". Hiện nguyên văn; có thể `null` |
| `cropGroup` | `RICE`, `FRUIT_TREE`, `INDUSTRIAL_CROP`, `VEGETABLE`, `OTHER` |
| `declaredAreaHa` | Diện tích khách khai (ha) |
| `measuredAreaHa` | Diện tích đo từ ranh (ha) |
| `areaMismatchFlagged` | `true` khi hai diện tích lệch quá mức cho phép. Chỉ cảnh báo, vẫn duyệt được |
| `polygonGeoJson` | **Chuỗi** GeoJSON, phải `JSON.parse`. Tọa độ theo thứ tự `[kinh độ, vĩ độ]` |
| `obstacles` | Vật cản: `POWER_LINE` dây điện, `TREE` cây cao, `WATER` kênh mương, `BUILDING` sát nhà dân |
| `obstacleNote` | Vật cản khách tự ghi, có thể `null` |
| `validPhotoCount` | Số ảnh chụp trong ranh |
| `photos[].insidePolygon` | Ảnh có được tính là trong ranh không. Backend chừa sai số GPS 15 m sát ranh, nên web phải dùng giá trị này, **không tự tính lại** |
| `terrainNotice` | Lời báo khách khi quản lý sửa địa hình lúc duyệt, `null` nếu không sửa hoặc địa hình đã đổi sau đó |
| `rejectionReason` | Lý do từ chối, chỉ có khi `status` là `REJECTED` |

## 3. Duyệt hoặc từ chối

`POST /admin/gardens/{gardenId}/review`

Chỉ duyệt hoặc từ chối được vườn đang `PENDING_REVIEW`.

Duyệt:

```json
{ "decision": "APPROVED" }
```

Từ chối:

```json
{ "decision": "REJECTED", "reason": "Ảnh mờ, chụp lại" }
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `decision` | Có | `APPROVED` hoặc `REJECTED` |
| `reason` | Khi từ chối | Tối đa 1000 ký tự. Khi duyệt thì chỉ lưu vào nhật ký, khách không thấy; web dùng để ghi lại việc sửa địa hình |
| `confirmedDifficultTerrain` | Không | Dùng cho bước 9.1, chỉ có tác dụng khi duyệt: `true` là địa hình khó, `false` là bình thường. Bỏ trống thì giữ địa hình khách khai |

Trả về `200` với vườn sau khi xử lý, dạng như ở mục 2. Nếu địa hình bị sửa, app của khách hiện lời báo trên thẻ vườn (trường `terrainNotice`).

## 4. Xem ảnh vườn

`GET /admin/documents/view?key={storageKey}` trả về nội dung file ảnh.

API này cần token nên không đặt thẳng vào `<img src>`. Tải ảnh kèm header rồi dùng `URL.createObjectURL`, và nhớ `encodeURIComponent` cho `key`.

## Lỗi

```json
{
  "timestamp": "2027-01-01T00:00:00Z",
  "status": 409,
  "code": "GARDEN_NOT_PENDING",
  "message": "Vườn không còn chờ duyệt. Danh sách đã thay đổi, hãy tải lại.",
  "path": "/api/v1/admin/gardens/.../review",
  "fieldErrors": {}
}
```

| HTTP | `code` | Khi nào | Web nên làm |
|---|---|---|---|
| 400 | `REJECTION_REASON_REQUIRED` | Từ chối mà không có lý do | Yêu cầu nhập lý do |
| 401 | | Chưa đăng nhập hoặc token hết hạn | Đưa về màn hình đăng nhập |
| 403 | | Tài khoản không phải `ADMIN` | Báo không có quyền |
| 404 | `GARDEN_NOT_FOUND` | Không có vườn này | Báo và tải lại danh sách |
| 409 | `GARDEN_NOT_PENDING` | Khách đã rút về hoặc quản lý khác đã xử lý | Báo và tải lại danh sách |
| 422 | `NO_FLY_ZONE_VIOLATION` | Duyệt vườn chạm vùng đang cấm bay | Hiện `message`, không duyệt |

Bốn lỗi có `code` trong bảng đều có `message` tiếng Việt, hiện thẳng cho quản lý được.

## Hành vi cần có ở trang vườn

1. Tải lại danh sách khi mở trang và khi quay lại tab, kèm nút "Tải lại".
2. Hiện `cropType` nguyên văn. Cây ngoài lúa, sầu riêng, xoài cho vào nhóm lọc "Cây khác".
3. Tải lỗi lần đầu: hiện câu lỗi và nút "Thử lại". Đã có danh sách thì giữ lại và báo đang hiện dữ liệu cũ.
4. Chỉ hiện nút duyệt và từ chối khi `status` là `PENDING_REVIEW`.
