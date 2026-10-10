// Hằng số cấu hình dùng chung. Dịch vụ và phí lấy từ API (xem stores/CatalogContext), không đặt ở đây.

/** Vị trí pilot (Làng ĐH Thủ Đức) dùng khi khách từ chối quyền GPS. */
export const PILOT_LOCATION = { lat: 10.87, lng: 106.803 };

/** Số hotline hỗ trợ thật, cấu hình lúc build (EXPO_PUBLIC_SUPPORT_PHONE). Không đặt → ẩn nút gọi hỗ trợ. */
export const SUPPORT_PHONE: string = (process.env.EXPO_PUBLIC_SUPPORT_PHONE ?? '').trim();
