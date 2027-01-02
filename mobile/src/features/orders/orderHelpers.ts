import type {
  CancelReason,
  ContractStatus,
  OrderStatus,
  PaymentStatus,
  PaymentType,
} from '../../api/order';

export const MIN_FLIGHT_LEAD_DAYS = 7;
export const FREE_CANCEL_HOURS = 24;

export interface StatusMeta {
  label: string;
  bg: string;
  text: string;
  border: string;
}

export const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
  DRAFT: { label: 'Bản nháp', bg: '#F3F4F6', text: '#374151', border: '#D1D5DB' },
  PENDING_MATCHING: { label: 'Đang ghép', bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
  MATCHING: { label: 'Đang ghép', bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
  QUOTED: { label: 'Đã báo giá', bg: '#DBEAFE', text: '#1D4ED8', border: '#BFDBFE' },
  CONTRACT_PENDING: { label: 'Chờ hợp đồng', bg: '#DBEAFE', text: '#1D4ED8', border: '#BFDBFE' },
  AWAITING_PAYMENT: { label: 'Chờ thanh toán', bg: '#DBEAFE', text: '#1D4ED8', border: '#BFDBFE' },
  PENDING_PARTNER: { label: 'Chờ đối tác', bg: '#FEF3C7', text: '#B45309', border: '#FCD34D' },
  AWAITING_DEPOSIT: { label: 'Chờ đặt cọc', bg: '#DBEAFE', text: '#1D4ED8', border: '#93C5FD' },
  SCHEDULED: { label: 'Đã lên lịch', bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
  IN_PROGRESS: { label: 'Đang phun', bg: '#CCFBF1', text: '#0F766E', border: '#5EEAD4' },
  PARTIALLY_DONE: { label: 'Chưa hoàn thành', bg: '#FEF3C7', text: '#B45309', border: '#FCD34D' },
  AWAITING_ACCEPTANCE: { label: 'Chờ nghiệm thu', bg: '#E0E7FF', text: '#4338CA', border: '#C7D2FE' },
  PENDING_ACCEPTANCE: { label: 'Chờ nghiệm thu', bg: '#E0E7FF', text: '#4338CA', border: '#C7D2FE' },
  AWAITING_FINAL_PAYMENT: { label: 'Chờ quyết toán', bg: '#DBEAFE', text: '#1D4ED8', border: '#93C5FD' },
  COMPLETED: { label: 'Hoàn thành', bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
  DISPUTED: { label: 'Khiếu nại', bg: '#FEE2E2', text: '#B91C1C', border: '#FCA5A5' },
  CANCELLED: { label: 'Đã hủy', bg: '#FEE2E2', text: '#B91C1C', border: '#FCA5A5' },
  NO_PARTNER_FOUND: { label: 'Không có đối tác', bg: '#FEE2E2', text: '#B91C1C', border: '#FCA5A5' },
  EXPIRED: { label: 'Hết hạn', bg: '#F3F4F6', text: '#4B5563', border: '#D1D5DB' },
};

export const CANCEL_REASON_LABELS: Record<CancelReason, string> = {
  NO_PARTNER: 'Chưa tìm được đối tác phù hợp',
  HOLD_EXPIRED: 'Hết hạn giữ chỗ 30 phút chưa đặt cọc',
  CUSTOMER_CANCEL: 'Khách hàng đã hủy hợp đồng',
  PARTNER_CANCEL: 'Đối tác đã hủy hợp đồng',
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  PENDING_SIGNATURES: 'Chờ xác nhận',
  PARTIALLY_SIGNED: 'Đối tác đã xác nhận',
  SIGNED: 'Hai bên đã ký',
  VOIDED: 'Đã hủy hiệu lực',
  EXPIRED: 'Đã hết hạn',
};

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  DEPOSIT: 'Đặt cọc 50%',
  FINAL: 'Thanh toán cuối',
  REFUND: 'Hoàn tiền cọc',
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, StatusMeta> = {
  PENDING: { label: 'Chờ thanh toán', bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
  PAID: { label: 'Đã thanh toán', bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
  FAILED: { label: 'Thất bại', bg: '#FEE2E2', text: '#B91C1C', border: '#FCA5A5' },
  REFUND_PENDING: { label: 'Đang hoàn tiền', bg: '#DBEAFE', text: '#1D4ED8', border: '#BFDBFE' },
  REFUNDED: { label: 'Đã hoàn tiền', bg: '#E0E7FF', text: '#4338CA', border: '#C7D2FE' },
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function getMinFlightDate(baseNowMs: number = Date.now()): Date {
  const dt = new Date(baseNowMs);
  dt.setHours(0, 0, 0, 0);
  dt.setDate(dt.getDate() + MIN_FLIGHT_LEAD_DAYS);
  return dt;
}

export function formatLocalDateToIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatIsoDateVN(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeVN(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} · ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

export function isWithinFreeCancelWindow(
  depositPaidAt: string | null | undefined,
  nowMs: number,
): boolean {
  if (!depositPaidAt) return true;
  const paidMs = Date.parse(depositPaidAt);
  if (Number.isNaN(paidMs)) return true;
  return nowMs <= paidMs + FREE_CANCEL_HOURS * 60 * 60 * 1000;
}

export function formatCountdownMs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }
  return `${pad2(m)}:${pad2(s)}`;
}
