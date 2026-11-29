// Trang thai don hang — BAN SAO BAT BUOC tu ERD §7.1 (du 14 gia tri).
export const ORDER_STATUS = {
  PENDING_CONFIRMATION: 'PENDING_CONFIRMATION',
  REQUESTED: 'REQUESTED',
  ASSIGNED: 'ASSIGNED',
  ARRIVED: 'ARRIVED',
  CHECKING: 'CHECKING',
  WAITING_FOR_APPROVAL: 'WAITING_FOR_APPROVAL',
  APPROVED: 'APPROVED',
  IN_PROGRESS: 'IN_PROGRESS',
  ADDITIONAL_QUOTE: 'ADDITIONAL_QUOTE',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_PARTNER_FOUND: 'NO_PARTNER_FOUND',
  EXPIRED: 'EXPIRED',
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_CONFIRMATION: 'Chờ xác nhận',
  REQUESTED: 'Đang tìm thợ',
  ASSIGNED: 'Thợ đang tới',
  ARRIVED: 'Thợ đã tới nơi',
  CHECKING: 'Đang kiểm tra xe',
  WAITING_FOR_APPROVAL: 'Chờ bạn duyệt giá',
  APPROVED: 'Đã duyệt giá',
  IN_PROGRESS: 'Đang sửa',
  ADDITIONAL_QUOTE: 'Có báo giá bổ sung',
  PAUSED: 'Tạm dừng',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
  NO_PARTNER_FOUND: 'Chưa tìm được thợ',
  EXPIRED: 'Đã hết hạn',
};

/** Nhãn trong dashboard đối tác — chủ thể chờ quyết định là khách hàng. */
export const PARTNER_ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_CONFIRMATION: 'Chờ khách xác nhận',
  REQUESTED: 'Đang tìm thợ',
  ASSIGNED: 'Đang di chuyển đến khách',
  ARRIVED: 'Đã đến nơi',
  CHECKING: 'Đang kiểm tra xe',
  WAITING_FOR_APPROVAL: 'Chờ khách duyệt giá',
  APPROVED: 'Khách đã duyệt giá',
  IN_PROGRESS: 'Đang sửa xe',
  ADDITIONAL_QUOTE: 'Chờ khách duyệt giá bổ sung',
  PAUSED: 'Tạm dừng',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
  NO_PARTNER_FOUND: 'Không tìm được thợ',
  EXPIRED: 'Đã hết hạn',
};

const TERMINAL_STATUSES: OrderStatus[] = [
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.CANCELLED,
  ORDER_STATUS.NO_PARTNER_FOUND,
  ORDER_STATUS.EXPIRED,
];

export const isTerminal = (s?: OrderStatus): boolean =>
  !!s && TERMINAL_STATUSES.includes(s);
