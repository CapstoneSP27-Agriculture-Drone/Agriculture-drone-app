// Dữ liệu tĩnh — bảng giá dịch vụ MVP, thông tin thợ mẫu.
import { ServiceItem, MechanicInfo } from '../types';

export const ASSETS = {
  // Dung require() cho local assets hoac URL string cho remote
  mechanicTuan: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBCpIbCKLzT9TdEuxBAhBakbQIhh9oBv_59Y4KR5d644VMFKV1gSisX5vhmTvGk8xp3vGOGmZWOYhI_kszZWD2-dlg1QUaO3CfFRJZcreTIOkuVyex6vmNKIR4jx52E6mmokeXloO8URmcR0Js1r_3L1pYt_QDPeTwsKxeg78gPq8tYs5EPqmnG5WIUgu5NH7iT8LqFNKpqVPLtnAPnAlWiZD6dD_XHzSN5k46UCARGD94mZyBrVzYa',
  mechanicAvatarHome: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBOxdAY5qdmSliO2TaCPt9MpLM3PUpI2ZUEss7Qxde8pbTl1KsoxscmKrTjbX6J43KdcxksjpzJBdcRlRWRQx7CpofXnwRN5gri8V14GvqviQKPxyPHF_I_bgbArXiPBhg_8uLpGukiNP7XRuO4HuT0KQRcepPfBQYcBMjg3y40G0jaeBo3RWFB2TyO64xFh-_u5Lcx7d3haRvyXeyW0LfSwZa-SdWLwcANcmPfGxMJ8xpDKBMCc0-T',
};

export const SERVICES: ServiceItem[] = [
  { id: 'tire-patch',  name: 'Vá xe lưu động',          desc: 'Thủng lốp, cán đinh',           price: 80000,  priceDisplay: '80.000',  badge: '10 phút',       badgeColor: 'tertiary',  icon: 'album' },
  { id: 'tire-pump',   name: 'Bơm lốp tận nơi',          desc: 'Non hơi, xuống lốp',             price: 50000,  priceDisplay: '50.000',  badge: 'Nhanh',         badgeColor: 'tertiary',  icon: 'air' },
  { id: 'tube-replace',name: 'Thay ruột xe',              desc: 'Xe số 130k · tay ga 160k',       price: 130000, priceDisplay: '130.000', badge: 'Phổ biến',      badgeColor: 'primary',   icon: 'donut_large' },
  { id: 'battery-jump',name: 'Kích bình ắc quy',          desc: 'Hết điện, không đề được',        price: 80000,  priceDisplay: '80.000',                                                    icon: 'battery_charging_full' },
  { id: 'chain-fix',   name: 'Căng sên',                  desc: 'Tuột xích, kẹt sên máy',         price: 60000,  priceDisplay: '60.000',                                                    icon: 'settings' },
  { id: 'chain-clean', name: 'Vệ sinh / bôi trơn sên',   desc: 'Sên khô, kêu rít khi chạy',      price: 90000,  priceDisplay: '90.000',                                                    icon: 'cleaning_services' },
  { id: 'oil-change',  name: 'Thay nhớt tận nơi',         desc: 'Cần nhớt, bỏ máy dọc đường',    price: 180000, priceDisplay: '180.000',                                                   icon: 'water_drop' },
  { id: 'towing',      name: 'Chở / kéo xe về tiệm',      desc: 'Hỏng nặng · +10–12k/km',        price: 60000,  priceDisplay: '60.000',  badge: 'Xe chuyên dụng', badgeColor: 'secondary', icon: 'rv_hookup' },
];

export const DEFAULT_MECHANIC: MechanicInfo = {
  name: 'Nguyễn Văn Tuấn',
  rating: 4.9,
  ratingCount: 1420,
  completedJobs: 480,
  vehicle: 'Honda Wave Alpha',
  licensePlate: '59-V1 824.96',
  team: 'Kỹ thuật viên bậc 3 · Fix&Go Đội 4 (Q.1)',
  phone: '0908 123 456',
  avatar: ASSETS.mechanicTuan,
  distance: '1.2 km',
  eta: '6 – 8 phút',
};

/** Vị trí pilot (Làng ĐH Thủ Đức) dùng khi khách từ chối quyền GPS. */
export const PILOT_LOCATION = { lat: 10.87, lng: 106.803 };

/** Số hotline hỗ trợ thật, cấu hình lúc build (EXPO_PUBLIC_SUPPORT_PHONE). Không đặt → ẩn nút gọi hỗ trợ. */
export const SUPPORT_PHONE: string = (process.env.EXPO_PUBLIC_SUPPORT_PHONE ?? '').trim();

/** Phí xuất phát mặc định (khớp với seed data trong DB của Backend: 30.000 VNĐ). */
export const DEFAULT_CALL_OUT_FEE = 30000;

