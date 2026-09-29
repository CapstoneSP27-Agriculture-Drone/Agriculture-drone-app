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
  PENDING_CONFIRMATION: 'Cho xac nhan',
  REQUESTED: 'Dang tim tho',
  ASSIGNED: 'Tho dang toi',
  ARRIVED: 'Tho da toi noi',
  CHECKING: 'Dang kiem tra xe',
  WAITING_FOR_APPROVAL: 'Cho ban duyet gia',
  APPROVED: 'Da duyet gia',
  IN_PROGRESS: 'Dang sua',
  ADDITIONAL_QUOTE: 'Co bao gia bo sung',
  PAUSED: 'Tam dung',
  COMPLETED: 'Hoan tat',
  CANCELLED: 'Da huy',
  NO_PARTNER_FOUND: 'Chua tim duoc tho',
  EXPIRED: 'Da het han',
};

const TERMINAL_STATUSES: OrderStatus[] = [
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.CANCELLED,
  ORDER_STATUS.NO_PARTNER_FOUND,
  ORDER_STATUS.EXPIRED,
];

export const isTerminal = (s?: OrderStatus): boolean =>
  !!s && TERMINAL_STATUSES.includes(s);
