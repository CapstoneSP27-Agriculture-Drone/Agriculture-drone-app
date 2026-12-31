// Phiên bản 0.1 (31/12/2026): thêm giấy phép mới gửi.
import axios from 'axios';

import { apiClient } from './client';

export type LicenseClass = 'BASIC_UNDER_2KG' | 'EQUIPMENT_CONTROL';
export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type OperationalStatus = 'ACTIVE' | 'LOWER_PRIORITY' | 'SUSPENDED';
export type DocumentReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
export type DroneStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE' | 'RETIRED';

export type PartnerStateLabel =
  | 'UNREGISTERED'
  | 'SUBMITTED'
  | 'DOC_REJECTED'
  | 'ACTIVE'
  | 'SUSPENDED';

export type DroneStateLabel = 'SUBMITTED' | 'DOC_REJECTED' | 'APPROVED' | 'INACTIVE';

export type DroneCropType = 'RICE' | 'DURIAN' | 'MANGO';

export interface CropCapabilityInput {
  cropType: DroneCropType;
  swathWidthM: number;
  productivityHaPerHour: number;
}

export interface CropCapabilityResponse {
  cropType: DroneCropType;
  swathWidthM: number;
  productivityHaPerHour: number;
  hoursPerHa?: number | null;
  state: DroneStateLabel;
  reviewNote: string | null;
}

export interface PendingRegistrationResponse {
  registrationNo: string | null;
  registrationExpiryDate: string | null;
  registrationDocKey: string | null;
  state: DroneStateLabel;
  reviewNote: string | null;
}

export interface DroneEligibilityResponse {
  eligible: boolean;
  code: string | null;
  message: string | null;
  reason: string | null;
}

export interface SubmitFlightProfileRequest {
  displayName: string;
  contactPhone: string;
  dateOfBirth: string;
  licenseNo: string;
  licenseClass: LicenseClass;
  licenseIssuedDate?: string | null;
  licenseExpiryDate: string;
  licenseStorageKey: string;
  issuingAuthority?: string | null;
  baseLat: number;
  baseLng: number;
  serviceRadiusKm: number;
  serviceAreaGeojson?: string | null;
  province?: string | null;
  addressText?: string | null;
  flightPermitNo?: string | null;
  flightPermitExpiryDate?: string | null;
  flightPermitStorageKey?: string | null;
}

export interface SubmitDroneRequest {
  brand: string;
  modelName: string;
  serialNumber: string;
  registrationNo: string;
  registrationExpiryDate: string;
  registrationDocKey: string;
  nickname?: string | null;
  maxTakeoffWeightKg: number;
  tankCapacityL: number;
  swathWidthM: number;
  productivityHaPerHour: number;
  imageUrl: string;
  crops?: CropCapabilityInput[];
  cropTypes?: DroneCropType[];
}

export interface LicenseInfoResponse {
  documentId: string;
  documentNo: string;
  licenseClass: LicenseClass;
  issuingAuthority: string | null;
  issuedDate: string | null;
  expiryDate: string | null;
  storageKey: string;
  reviewStatus: DocumentReviewStatus;
  reviewNote: string | null;
  expiringSoon: boolean;
  expired: boolean;
  daysUntilExpiry: number;
}

export interface FlightPermitInfoResponse {
  documentId: string;
  documentNo: string;
  expiryDate: string | null;
  storageKey: string;
  reviewStatus: DocumentReviewStatus;
  reviewNote: string | null;
  expiringSoon: boolean;
  expired: boolean;
  daysUntilExpiry: number;
}

export interface DroneResponse {
  id: string;
  brand: string;
  modelName: string;
  serialNumber: string;
  registrationNo: string | null;
  registrationExpiryDate: string | null;
  registrationDocKey: string | null;
  nickname: string | null;
  maxTakeoffWeightKg: number | null;
  tankCapacityL: number | null;
  swathWidthM: number | null;
  productivityHaPerHour: number | null;
  imageUrl: string | null;
  crops?: CropCapabilityResponse[];
  status: DroneStatus;
  reviewStatus: VerificationStatus;
  stateLabel: DroneStateLabel;
  inactiveReason?: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  pendingRegistration?: PendingRegistrationResponse | null;
  expiringSoon: boolean;
  expired: boolean;
  daysUntilExpiry: number;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerMeResponse {
  registered: boolean;
  userId: string;
  displayName: string | null;
  contactPhone: string | null;
  dateOfBirth: string | null;
  baseLat: number | null;
  baseLng: number | null;
  serviceRadiusKm: number | null;
  serviceAreaGeojson: string | null;
  province: string | null;
  addressText: string | null;
  verificationStatus: VerificationStatus | null;
  operationalStatus: OperationalStatus | null;
  stateLabel: PartnerStateLabel;
  verificationNote: string | null;
  verifiedAt: string | null;
  eligibleForOrders: boolean;
  license: LicenseInfoResponse | null;
  flightPermit: FlightPermitInfoResponse | null;
  /** Giấy mới gửi thay giấy đang dùng: chờ duyệt hoặc vừa bị từ chối; null khi không có. */
  licenseUpdate?: LicenseInfoResponse | null;
  flightPermitUpdate?: FlightPermitInfoResponse | null;
  drones: DroneResponse[];
  expiryWarnings: string[];
}

export interface ApiErrorResponse {
  timestamp?: string;
  status?: number;
  code?: string;
  message?: string;
  path?: string;
  fieldErrors?: Record<string, string>;
}

export async function fetchMyPartnerProfile(): Promise<PartnerMeResponse> {
  const { data } = await apiClient.get<PartnerMeResponse>('/partner/me');
  return data;
}

export async function registerPartnerProfile(
  payload: SubmitFlightProfileRequest,
): Promise<PartnerMeResponse> {
  const { data } = await apiClient.post<PartnerMeResponse>('/partner-registration', payload);
  return data;
}

export async function updatePartnerProfile(
  payload: SubmitFlightProfileRequest,
): Promise<PartnerMeResponse> {
  const { data } = await apiClient.put<PartnerMeResponse>('/partner/profile', payload);
  return data;
}

export async function fetchMyDrones(): Promise<DroneResponse[]> {
  const { data } = await apiClient.get<DroneResponse[]>('/partner/drones');
  return data;
}

export async function fetchDroneEligibility(): Promise<DroneEligibilityResponse> {
  const { data } = await apiClient.get<DroneEligibilityResponse>('/partner/drones/eligibility');
  return data;
}

export async function fetchMyDroneDetail(droneId: string): Promise<DroneResponse> {
  const { data } = await apiClient.get<DroneResponse>(`/partner/drones/${droneId}`);
  return data;
}

export async function createPartnerDrone(payload: SubmitDroneRequest): Promise<DroneResponse> {
  const { data } = await apiClient.post<DroneResponse>('/partner/drones', payload);
  return data;
}

export async function updatePartnerDrone(
  droneId: string,
  payload: SubmitDroneRequest,
): Promise<DroneResponse> {
  const { data } = await apiClient.put<DroneResponse>(`/partner/drones/${droneId}`, payload);
  return data;
}

export async function uploadPublicPhotoBase64(base64: string): Promise<string> {
  const { data } = await apiClient.post<{ url: string }>('/uploads', { base64 });
  return data.url;
}

export async function uploadPrivateKycBase64(base64: string): Promise<string> {
  const { data } = await apiClient.post<{ storageKey: string }>('/uploads/kyc', { base64 });
  return data.storageKey;
}

export async function fetchKycSignedUrl(storageKey: string): Promise<string> {
  const { data } = await apiClient.get<{ url: string }>('/uploads/kyc/signed-url', {
    params: { key: storageKey },
  });
  return data.url;
}

export function extractApiErrorMessage(error: unknown, fallback = 'Đã xảy ra lỗi kết nối máy chủ.'): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const payload = error.response?.data;
    if (payload?.fieldErrors && typeof payload.fieldErrors === 'object') {
      const entries = Object.entries(payload.fieldErrors).filter(
        ([, msg]) => typeof msg === 'string' && msg.trim().length > 0,
      );
      if (entries.length > 0) {
        return entries.map(([field, msg]) => `${field}: ${msg}`).join('\n');
      }
    }
    if (payload?.message) {
      return payload.message;
    }
    if (error.response?.status === 401) {
      return 'Vui lòng đăng nhập để thực hiện thao tác này.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
