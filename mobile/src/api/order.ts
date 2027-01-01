import axios from 'axios';

import { apiClient } from './client';
import type { CropGroup } from '../features/garden/types';

export type OrderStatus =
  | 'DRAFT'
  | 'PENDING_MATCHING'
  | 'MATCHING'
  | 'QUOTED'
  | 'CONTRACT_PENDING'
  | 'AWAITING_PAYMENT'
  | 'PENDING_PARTNER'
  | 'AWAITING_DEPOSIT'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'PARTIALLY_DONE'
  | 'AWAITING_ACCEPTANCE'
  | 'PENDING_ACCEPTANCE'
  | 'AWAITING_FINAL_PAYMENT'
  | 'COMPLETED'
  | 'DISPUTED'
  | 'CANCELLED'
  | 'NO_PARTNER_FOUND'
  | 'EXPIRED';

export type MatchingOfferStatus =
  | 'OFFERED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'TIMEOUT'
  | 'WITHDRAWN'
  | 'SUPERSEDED'
  | 'CANCELLED';

export type CancelReason =
  | 'NO_PARTNER'
  | 'HOLD_EXPIRED'
  | 'CUSTOMER_CANCEL'
  | 'PARTNER_CANCEL';

export type CancellationSource = 'FARMER' | 'PARTNER' | 'ADMIN' | 'SYSTEM';

export type ContractStatus =
  | 'PENDING_SIGNATURES'
  | 'PARTIALLY_SIGNED'
  | 'SIGNED'
  | 'VOIDED'
  | 'EXPIRED';

export type PaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export type PaymentType = 'DEPOSIT' | 'FINAL' | 'REFUND';

export interface CreateOrderRequest {
  fieldId: string;
  flightDate: string; // YYYY-MM-DD
  pesticideNote?: string | null;
}

export interface AcceptOfferRequest {
  droneId: string;
}

export interface CancelOrderRequest {
  reason?: string | null;
}

export interface OrderPricingBreakdown {
  distanceKm: number;
  flyFee: number;
  travelFee: number;
  surcharge: number;
  quotedTotal: number;
  depositAmount: number;
  estimatedFlightKm: number;
}

export interface ContractSummary {
  id: string;
  contractNo: string;
  status: ContractStatus;
  contentSnapshot: string;
  contentHash: string;
  totalAmount: number;
  partnerSignedAt: string | null;
  farmerSignedAt: string | null;
  confirmedAt: string | null;
  expiresAt: string | null;
}

export interface PaymentSummary {
  id: string;
  type: PaymentType;
  amount: number;
  provider: string;
  gatewayRef: string | null;
  checkoutUrl: string | null;
  status: PaymentStatus;
  paidAt: string | null;
  note: string | null;
  createdAt: string;
}

export interface EligibleDroneOption {
  id: string;
  brand: string;
  modelName: string;
  serialNumber: string;
  tankCapacityL: number | null;
  swathWidthM: number | null;
  productivityHaPerHour: number | null;
}

export interface OrderResponse {
  id: string;
  orderCode: string;
  status: OrderStatus;
  cancelReason: CancelReason | null;
  cancellationSource: CancellationSource | null;
  cancellationReason: string | null;
  farmerId: string;
  farmerName: string | null;
  farmerPhone: string | null;
  fieldId: string | null;
  fieldName: string | null;
  cropGroup: CropGroup | null;
  cropType: string | null;
  difficultTerrain: boolean;
  areaHa: number;
  serviceProvince: string | null;
  fieldAddress: string | null;
  serviceLat: number;
  serviceLng: number;
  flightDate: string; // YYYY-MM-DD
  pesticideNote: string | null;
  partnerId: string | null;
  partnerDisplayName: string | null;
  partnerPhone: string | null;
  droneId: string | null;
  droneModelName: string | null;
  droneSerialNumber: string | null;
  matchingRoundNo: number;
  offeredPartnerCount: number;
  pricing: OrderPricingBreakdown | null;
  contract: ContractSummary | null;
  payments: PaymentSummary[];
  phonesUnlocked: boolean;
  offerExpiresAt: string | null;
  holdExpiresAt: string | null;
  depositPaidAt: string | null;
  contractConfirmedAt: string | null;
  matchedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerOfferResponse {
  offerId: string;
  orderId: string;
  orderCode: string;
  offerStatus: MatchingOfferStatus;
  fieldId: string | null;
  fieldName: string;
  cropGroup: CropGroup | null;
  cropType: string | null;
  difficultTerrain: boolean;
  areaHa: number;
  province: string | null;
  addressText: string | null;
  serviceLat: number;
  serviceLng: number;
  flightDate: string; // YYYY-MM-DD
  pesticideNote: string | null;
  distanceKm: number;
  estimatedEarning: number;
  offeredAt: string;
  offerExpiresAt: string;
  eligibleDrones: EligibleDroneOption[];
}

export interface DepositCheckoutResponse {
  paymentId: string;
  orderId: string;
  orderCode: string;
  amount: number;
  provider: string;
  gatewayRef: string | null;
  checkoutUrl: string | null;
  holdExpiresAt: string | null;
}

export interface WebhookResponse {
  processed: boolean;
  duplicate: boolean;
  outcome: string;
  orderId: string;
  orderStatus: OrderStatus;
}

interface RawApiError {
  status?: number;
  code?: string;
  message?: string;
  fieldErrors?: Record<string, string> | Array<{ field: string; message: string }>;
}

const ORDER_ERROR_MESSAGES: Record<string, string> = {
  LEAD_TIME_TOO_SHORT: 'Ngày bay phải cách hôm nay tối thiểu 7 ngày.',
  GARDEN_NOT_APPROVED: 'Chỉ thửa ruộng đã được duyệt online mới có thể tạo hợp đồng bay.',
  NO_FLY_ON_DATE: 'Thửa ruộng nằm trong vùng cấm bay vào ngày đã chọn. Vui lòng chọn ngày khác.',
  ORDER_TAKEN: 'Đơn đã có người nhận.',
  CAPACITY_EXCEEDED: 'Thiết bị bay không còn đủ sức chứa trong ngày bay đã chọn.',
  OFFER_EXPIRED: 'Lời mời nhận đơn đã hết hạn 12 giờ.',
  HOLD_EXPIRED: 'Đã hết thời gian giữ chỗ 30 phút. Vui lòng tạo hợp đồng mới.',
  PARTNER_PREVIOUSLY_CANCELLED: 'Bạn đã hủy hợp đồng này trước đó nên không thể nhận lại.',
  LICENSE_EXPIRED: 'Giấy phép điều khiển drone không còn hiệu lực vào ngày bay.',
  PARTNER_NOT_ACTIVE: 'Hồ sơ đối tác của bạn chưa ở trạng thái hoạt động (ACTIVE).',
  PARTNER_REQUIRED: 'Bạn cần được duyệt hồ sơ đối tác bay trước khi nhận đơn.',
  ACCOUNT_LOCKED: 'Tài khoản của bạn đã bị khóa.',
};

export interface ParsedOrderError {
  status?: number;
  code?: string;
  message: string;
}

export function extractOrderApiError(
  error: unknown,
  fallback = 'Không thể kết nối máy chủ. Vui lòng thử lại.',
): ParsedOrderError {
  if (axios.isAxiosError<RawApiError>(error)) {
    const status = error.response?.status;
    const payload = error.response?.data;
    const code = payload?.code;

    if (code && ORDER_ERROR_MESSAGES[code]) {
      return {
        status,
        code,
        message: payload?.message || ORDER_ERROR_MESSAGES[code],
      };
    }

    if (payload?.fieldErrors) {
      if (Array.isArray(payload.fieldErrors) && payload.fieldErrors.length > 0) {
        return {
          status,
          code,
          message: payload.fieldErrors.map((f) => f.message).join('\n'),
        };
      }
      if (!Array.isArray(payload.fieldErrors)) {
        const entries = Object.values(payload.fieldErrors).filter(Boolean);
        if (entries.length > 0) {
          return {
            status,
            code,
            message: entries.join('\n'),
          };
        }
      }
    }

    if (payload?.message) {
      return { status, code, message: payload.message };
    }
    if (status === 401) {
      return { status, code, message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
    }
    if (status === 403) {
      return { status, code, message: 'Bạn không có quyền thực hiện thao tác này.' };
    }
    return { status, code, message: fallback };
  }

  if (error instanceof Error && error.message) {
    return { message: error.message };
  }
  return { message: fallback };
}

export async function createOrderApi(payload: CreateOrderRequest): Promise<OrderResponse> {
  const { data } = await apiClient.post<OrderResponse>('/orders', payload);
  return data;
}

export async function fetchMyOrdersApi(): Promise<OrderResponse[]> {
  const { data } = await apiClient.get<OrderResponse[]>('/orders');
  return data;
}

export async function fetchOrderDetailApi(orderId: string): Promise<OrderResponse> {
  const { data } = await apiClient.get<OrderResponse>(`/orders/${orderId}`);
  return data;
}

export async function confirmAndInitDepositApi(orderId: string): Promise<DepositCheckoutResponse> {
  const { data } = await apiClient.post<DepositCheckoutResponse>(
    `/orders/${orderId}/confirm-deposit`,
  );
  return data;
}

export async function initiateFinalPaymentApi(orderId: string): Promise<DepositCheckoutResponse> {
  const { data } = await apiClient.post<DepositCheckoutResponse>(
    `/orders/${orderId}/final-payment`,
  );
  return data;
}

export async function cancelOrderApi(
  orderId: string,
  payload?: CancelOrderRequest,
): Promise<OrderResponse> {
  const { data } = await apiClient.post<OrderResponse>(`/orders/${orderId}/cancel`, payload ?? {});
  return data;
}

export async function fetchPartnerOffersApi(): Promise<PartnerOfferResponse[]> {
  const { data } = await apiClient.get<PartnerOfferResponse[]>('/partner/offers');
  return data;
}

export async function acceptPartnerOfferApi(
  orderId: string,
  payload: AcceptOfferRequest,
): Promise<OrderResponse> {
  const { data } = await apiClient.post<OrderResponse>(
    `/partner/offers/${orderId}/accept`,
    payload,
  );
  return data;
}

export async function completeMockDepositApi(paymentId: string): Promise<WebhookResponse> {
  const { data } = await apiClient.post<WebhookResponse>(
    `/payments/mock/${paymentId}/complete`,
  );
  return data;
}

export interface ExecutionLogItem {
  id: string;
  droneId: string | null;
  flightDate: string;
  sprayedAreaHa: number;
  unfinishedReason: string | null;
  flightLogPhotoUrl: string | null;
  plannedContinuation: boolean;
  createdAt: string;
}

export interface ExecutionStateResponse {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  plannedDays: number;
  daysFlown: number;
  measuredAreaHa: number;
  sprayedAreaHa: number;
  remainingAreaHa: number;
  resumeDate: string | null;
  proposedResumeDate: string | null;
  resumeDeadline: string | null;
  earlySettlementTotal: number | null;
  earlySettlementFinalDue: number | null;
  walletDeducted: number;
  bankRemainingDue: number;
  refundedToWallet: number;
  commissionAmount: number | null;
  partnerEarningAmount: number | null;
  checkoutUrl: string | null;
  logs: ExecutionLogItem[];
}

export async function fetchOrderExecution(orderId: string): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.get<ExecutionStateResponse>(`/orders/${orderId}/execution`);
  return data;
}

export async function startOrderSpraying(orderId: string): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(`/orders/${orderId}/execution/start`);
  return data;
}

export async function reportOrderProgress(
  orderId: string,
  payload: {
    completed: boolean;
    sprayedAreaHa: number;
    unfinishedReason?: string | null;
    flightLogPhotoUrl?: string | null;
  },
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/report-progress`,
    payload,
  );
  return data;
}

export async function proposeOrderResumeDate(
  orderId: string,
  resumeDate: string,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/propose-resume`,
    { resumeDate },
  );
  return data;
}

export async function respondOrderResumeDate(
  orderId: string,
  accept: boolean,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/respond-resume`,
    { accept },
  );
  return data;
}

export async function resumeOrderSpraying(
  orderId: string,
  droneId?: string | null,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/resume`,
    droneId ? { droneId } : {},
  );
  return data;
}

export async function disputeOrderEarlySettlement(
  orderId: string,
  reason: string,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/dispute-early-settlement`,
    { reason },
  );
  return data;
}

export async function acceptOrderExecutionApi(
  orderId: string,
  accepted: boolean,
  comment?: string | null,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/accept`,
    { accepted, comment: comment ?? null },
  );
  return data;
}

export async function rescheduleOrderExecutionApi(
  orderId: string,
  newFlightDate: string,
  reason?: string | null,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/reschedule`,
    { newFlightDate, reason: reason ?? null },
  );
  return data;
}

export async function reportOrderNoShowApi(
  orderId: string,
  reason: string,
): Promise<ExecutionStateResponse> {
  const { data } = await apiClient.post<ExecutionStateResponse>(
    `/orders/${orderId}/execution/report-no-show`,
    { reason },
  );
  return data;
}
