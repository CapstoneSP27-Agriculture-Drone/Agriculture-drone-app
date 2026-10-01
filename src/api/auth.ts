// Xac thuc bang OTP + JWT. Khop BE docs/api.md.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { api, setTokens } from './client';

export type AppRole = 'CUSTOMER' | 'P_IND' | 'P_SHOP' | 'P_STAFF' | 'ADMIN';

export interface OtpRequestResult {
  otpId: string;
  expiresInSec: number;
  /** Chi co khi backend chay OTP_DEV_ECHO=true (chua co SMS). */
  devCode?: string | null;
}
export interface AuthUser {
  id: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: string | null;
  avatarUrl: string | null;
  role: 'CUSTOMER' | 'PARTNER' | 'ADMIN';
  appRole: AppRole;
  status: 'ACTIVE' | 'LOCKED';
}

export interface UpdateProfileInput {
  fullName: string;
  email: string | null;
  dateOfBirth: string | null;
  avatarUrl: string | null;
}
export interface VerifyOtpResult {
  accessToken: string;
  refreshToken: string;
  role: AppRole;
  user: AuthUser;
}

export const requestOtp = (phone: string) =>
  api<OtpRequestResult>('/auth/otp', { auth: false, method: 'POST', body: { phone } });

export async function verifyOtp(otpId: string, code: string): Promise<VerifyOtpResult> {
  const deviceId = Device.modelId ?? Device.modelName ?? 'unknown';
  const res = await api<VerifyOtpResult>('/auth/otp/verify', {
    auth: false,
    method: 'POST',
    body: {
      otpId,
      code,
      platform: Platform.OS === 'android' ? 'ANDROID' : Platform.OS === 'ios' ? 'IOS' : 'WEB',
      deviceFingerprint: `${Platform.OS}-${deviceId}`.slice(0, 40),
    },
  });
  await setTokens(res.accessToken, res.refreshToken);
  return res;
}

export const me = () => api<AuthUser>('/users/me');

export const updateProfile = (profile: UpdateProfileInput) =>
  api<AuthUser>('/users/me', {
    method: 'PATCH',
    body: profile,
  });

export async function logout(): Promise<void> {
  try {
    await api<void>('/auth/logout', { method: 'POST' });
  } finally {
    await setTokens(null, null);
  }
}
