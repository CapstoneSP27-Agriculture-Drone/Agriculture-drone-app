# Fix&Go — app Mobile (khách + đối tác)

Ứng dụng Expo (React Native, Expo Router) cho cả hai vai trò: **khách** gọi thợ cứu hộ xe máy và **đối tác** (thợ độc lập,
chủ tiệm, thợ thuộc tiệm) nhận đơn. Backend: repo `BE` (Spring Boot). Trang quản trị chạy trên web (repo `FE`).

## Chạy thử

```bash
npm install
npx expo start          # Expo Go / emulator / development build
```

| Biến môi trường (tiền tố `EXPO_PUBLIC_`) | Ý nghĩa |
|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | Địa chỉ backend, vd `https://<tên-dịch-vụ>.onrender.com/api/v1`. Trống: `http://10.0.2.2:8080/api/v1` (Android emulator) |
| `EXPO_PUBLIC_SUPPORT_PHONE` | Hotline hỗ trợ. Trống thì ẩn nút gọi |
| `EXPO_PUBLIC_PARTNER_GPS` | `off` = app thợ **không** gửi GPS thật (chỉ để test hai app trên một máy). Để trống ở bản phát hành |

Backend thật ở máy bạn: chạy `BE/run-dev.ps1`, rồi đặt `EXPO_PUBLIC_API_BASE_URL` trỏ tới IP LAN của máy đó.

## Kiểm tra

```bash
npm run typecheck       # tsc --noEmit
npm run test:layout     # bố cục theo kích thước màn hình
npm run test:flow       # đơn nào chuyển sang màn nào
npm run test:kyc        # tải bộ ảnh KYC (thứ tự, thử lại không tải lại ảnh đã lên)
```

CI (`.github/workflows/ci.yml`) chạy cả bốn trên mỗi pull request. `.expo/types` do `expo start` sinh ra (typed routes); sau khi thêm
màn hình mới hãy chạy `npx expo start` một lần để `tsc` biết tuyến mới.

## Phát hành (EAS Build)

`eas.json` có ba profile. Đặt địa chỉ backend bằng biến môi trường EAS thay vì sửa file:

```bash
npm i -g eas-cli
eas login
eas env:create --environment production --name EXPO_PUBLIC_API_BASE_URL --value https://<backend>/api/v1 --visibility plaintext
eas build --profile preview --platform android      # APK nội bộ để thử trên máy thật
eas build --profile production --platform all       # bản gửi cửa hàng (cần tài khoản Apple/Google Play)
```

`bundleIdentifier` / `package` hiện là `com.fixngo.app`; đổi trước khi tạo ứng dụng trên App Store Connect / Google Play nếu cần.

## Quy ước

- Ảnh giấy tờ KYC chỉ đi qua `POST /uploads/kyc` (kho riêng tư); app chỉ giữ `storageKey` trả về, không có URL công khai.
- Không có mật khẩu: đăng nhập OTP, access token giữ trong RAM, refresh token trong `expo-secure-store`.
- Giá, phí, danh mục dịch vụ luôn lấy từ backend (`/services`, `/pricing`); không hard-code ở client.
