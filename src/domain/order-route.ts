// Màn hình khách tương ứng với trạng thái đơn (ERD §7.1). null = đơn đã kết thúc không có màn riêng.
import type { OrderStatus } from './status';

export type CustomerRoute =
  | '/(customer)/searching'
  | '/(customer)/quote-review'
  | '/(customer)/tracking'
  | '/(customer)/completed';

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

/** Các màn "theo dõi đơn": nơi app được phép tự chuyển màn theo trạng thái. */
export const CUSTOMER_WATCH_SEGMENTS = ['/searching', '/tracking', '/quote-review'] as const;
