// Màn hình khách & thợ tương ứng với trạng thái đơn (ERD §7.1). null = đơn đã kết thúc không có màn riêng.
import { isTerminal, type OrderStatus } from './status';

export type CustomerRoute =
  | '/(customer)/searching'
  | '/(customer)/quote-review'
  | '/(customer)/tracking'
  | '/(customer)/completed';

export type MechanicRoute =
  | '/(mechanic)/navigation'
  | '/(mechanic)/quote-create';

export function customerRouteFor(status: OrderStatus): CustomerRoute | null {
  switch (status) {
    case 'PENDING_CONFIRMATION':
    case 'REQUESTED':
      return '/(customer)/searching';
    case 'WAITING_FOR_APPROVAL':
    case 'ADDITIONAL_QUOTE':
      return '/(customer)/quote-review';
    case 'COMPLETED':
      return '/(customer)/completed';
    case 'CANCELLED':
    case 'NO_PARTNER_FOUND':
    case 'EXPIRED':
      return null;
    default:
      return '/(customer)/tracking';
  }
}

/** Chọn màn hình thợ tương ứng với trạng thái đơn đang nhận xử lý. */
export function mechanicRouteFor(status: OrderStatus): MechanicRoute | null {
  if (isTerminal(status)) return null;
  if (status === 'ASSIGNED') {
    return '/(mechanic)/navigation';
  }
  return '/(mechanic)/quote-create';
}

export interface ActiveBannerMeta {
  headline: string;
  stepBadge: string;
  icon: string;
  urgent?: boolean;
}

/** Thông điệp tiến trình hiển thị trên Active Order Floating Banner của Khách hàng. */
export function customerBannerMeta(status: OrderStatus): ActiveBannerMeta {
  switch (status) {
    case 'PENDING_CONFIRMATION':
    case 'REQUESTED':
      return {
        headline: '🔍 Đang tìm thợ cứu hộ...',
        stepBadge: 'Đang ghép thợ',
        icon: 'radio-outline',
      };
    case 'ASSIGNED':
      return {
        headline: '🛵 Thợ đang di chuyển tới bạn',
        stepBadge: 'Thợ đang đến',
        icon: 'navigate',
      };
    case 'ARRIVED':
    case 'CHECKING':
      return {
        headline: '🔎 Thợ đã tới nơi · Đang kiểm tra xe',
        stepBadge: 'Đang kiểm tra',
        icon: 'search',
      };
    case 'WAITING_FOR_APPROVAL':
    case 'ADDITIONAL_QUOTE':
      return {
        headline: '📋 Thợ đã gửi báo giá - Chờ bạn duyệt',
        stepBadge: 'Chờ duyệt báo giá',
        icon: 'document-text',
        urgent: true,
      };
    case 'APPROVED':
    case 'IN_PROGRESS':
    case 'PAUSED':
    default:
      return {
        headline: '🔧 Đang tiến hành sửa xe',
        stepBadge: 'Đang sửa chữa',
        icon: 'construct',
      };
  }
}

/** Thông điệp tiến trình hiển thị trên Active Order Floating Banner của Thợ (Partner/Mechanic). */
export function mechanicBannerMeta(status: OrderStatus): ActiveBannerMeta {
  switch (status) {
    case 'ASSIGNED':
      return {
        headline: '📍 Đang di chuyển tới khách',
        stepBadge: 'Di chuyển tới khách',
        icon: 'navigate',
      };
    case 'ARRIVED':
    case 'CHECKING':
      return {
        headline: '🚨 Đã tới nơi - Kiểm tra & lập báo giá',
        stepBadge: 'Lập báo giá',
        icon: 'clipboard',
        urgent: true,
      };
    case 'WAITING_FOR_APPROVAL':
    case 'ADDITIONAL_QUOTE':
      return {
        headline: '⏳ Đã gửi báo giá - Chờ khách duyệt',
        stepBadge: 'Chờ khách duyệt',
        icon: 'time',
      };
    case 'APPROVED':
    case 'IN_PROGRESS':
    case 'PAUSED':
    default:
      return {
        headline: '🔧 Đang sửa chữa - Chờ hoàn tất',
        stepBadge: 'Đang sửa xe',
        icon: 'construct',
      };
  }
}

/** Kiểm tra đơn có đang hoạt động (chưa hoàn tất và chưa bị hủy) hay không. */
export function isActiveOrderStatus(status?: OrderStatus | null): boolean {
  return !!status && !isTerminal(status);
}

/** Các màn "theo dõi đơn": nơi app được phép tự chuyển màn theo trạng thái. */
export const CUSTOMER_WATCH_SEGMENTS = ['/searching', '/tracking', '/quote-review'] as const;

