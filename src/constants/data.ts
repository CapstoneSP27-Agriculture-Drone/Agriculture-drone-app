// Du lieu tinh — bang gia dich vu MVP, thong tin tho mau.
import { ServiceItem, MechanicInfo } from '../types';

export const ASSETS = {
  // Dung require() cho local assets hoac URL string cho remote
  mechanicTuan: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBCpIbCKLzT9TdEuxBAhBakbQIhh9oBv_59Y4KR5d644VMFKV1gSisX5vhmTvGk8xp3vGOGmZWOYhI_kszZWD2-dlg1QUaO3CfFRJZcreTIOkuVyex6vmNKIR4jx52E6mmokeXloO8URmcR0Js1r_3L1pYt_QDPeTwsKxeg78gPq8tYs5EPqmnG5WIUgu5NH7iT8LqFNKpqVPLtnAPnAlWiZD6dD_XHzSN5k46UCARGD94mZyBrVzYa',
  mechanicAvatarHome: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBOxdAY5qdmSliO2TaCPt9MpLM3PUpI2ZUEss7Qxde8pbTl1KsoxscmKrTjbX6J43KdcxksjpzJBdcRlRWRQx7CpofXnwRN5gri8V14GvqviQKPxyPHF_I_bgbArXiPBhg_8uLpGukiNP7XRuO4HuT0KQRcepPfBQYcBMjg3y40G0jaeBo3RWFB2TyO64xFh-_u5Lcx7d3haRvyXeyW0LfSwZa-SdWLwcANcmPfGxMJ8xpDKBMCc0-T',
};

export const SERVICES: ServiceItem[] = [
  { id: 'tire-patch', name: 'Va xe luu dong', desc: 'Thung lop, can dinh', price: 80000, priceDisplay: '80.000', badge: '10 phut', badgeColor: 'tertiary', icon: 'album' },
  { id: 'tire-pump', name: 'Bom lop tan noi', desc: 'Non hoi, xuong lop', price: 50000, priceDisplay: '50.000', badge: 'Nhanh', badgeColor: 'tertiary', icon: 'air' },
  { id: 'tube-replace', name: 'Thay ruot xe', desc: 'Xe so 130k - tay ga 160k', price: 130000, priceDisplay: '130.000', badge: 'Pho bien', badgeColor: 'primary', icon: 'donut_large' },
  { id: 'battery-jump', name: 'Kich binh ac quy', desc: 'Het dien, khong de duoc', price: 80000, priceDisplay: '80.000', icon: 'battery_charging_full' },
  { id: 'chain-fix', name: 'Tang sen', desc: 'Tuot xich, ket sen may', price: 60000, priceDisplay: '60.000', icon: 'settings' },
  { id: 'chain-clean', name: 'Ve sinh / boi tron sen', desc: 'Sen kho, keu rit khi chay', price: 90000, priceDisplay: '90.000', icon: 'cleaning_services' },
  { id: 'oil-change', name: 'Thay nhot tan noi', desc: 'Can nhot, bo may doc duong', price: 180000, priceDisplay: '180.000', icon: 'water_drop' },
  { id: 'towing', name: 'Cho / keo xe ve tiem', desc: 'Hong nang - +10-12k/km', price: 60000, priceDisplay: '60.000', badge: 'Xe chuyen dung', badgeColor: 'secondary', icon: 'rv_hookup' },
];

export const DEFAULT_MECHANIC: MechanicInfo = {
  name: 'Nguyen Van Tuan',
  rating: 4.9,
  ratingCount: 1420,
  completedJobs: 480,
  vehicle: 'Honda Wave Alpha',
  licensePlate: '59-V1 824.96',
  team: 'Ky thuat vien bac 3 - Fix&Go Doi 4 (Q.1)',
  phone: '0908 123 456',
  avatar: ASSETS.mechanicTuan,
  distance: '1.2 km',
  eta: '6 - 8 phut',
};

/** Vi tri pilot (Lang DH Thu Duc) dung khi khach tu choi quyen GPS. */
export const PILOT_LOCATION = { lat: 10.87, lng: 106.803 };
