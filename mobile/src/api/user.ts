import { apiClient } from './client';

export type UserRole = 'FARMER' | 'PARTNER' | 'PILOT' | 'ADMIN';
export type AccountStatus = 'PENDING' | 'ACTIVE' | 'LOCKED';
export type KycStatus = 'UNSUBMITTED' | 'RETRY_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface UserResponse {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  avatarUrl: string | null;
  role: UserRole;
  appRole: string;
  status: AccountStatus;
  kycStatus: KycStatus;
  kycIdNumber: string | null;
  kycFrontKey: string | null;
  kycBackKey: string | null;
  kycSelfieKey: string | null;
  kycNote: string | null;
  kycReviewedAt: string | null;
  kycFaceAttempts?: number;
  kycMaxFaceAttempts?: number;
  kycRemainingFaceAttempts?: number;
  kycDateOfBirth?: string | null;
  province: string | null;
  addressText: string | null;
  createdAt: string;
}

export interface UpdateProfileRequest {
  fullName: string;
  phone?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  province?: string | null;
  addressText?: string | null;
}

export interface SubmitKycRequest {
  fullName: string;
  idNumber: string;
  phone: string;
  idFrontKey: string;
  idBackKey: string;
  selfieKey: string;
}

export async function fetchMyUser(): Promise<UserResponse> {
  const { data } = await apiClient.get<UserResponse>('/users/me');
  return data;
}

export async function updateMyProfile(payload: UpdateProfileRequest): Promise<UserResponse> {
  const { data } = await apiClient.patch<UserResponse>('/users/me', payload);
  return data;
}

export async function submitMyKyc(payload: SubmitKycRequest): Promise<UserResponse> {
  const { data } = await apiClient.put<UserResponse>('/users/me/kyc', payload);
  return data;
}

export async function updateMyPushToken(expoPushToken: string): Promise<void> {
  await apiClient.put('/users/me/push-token', { expoPushToken });
}
