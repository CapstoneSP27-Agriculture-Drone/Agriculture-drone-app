import { apiClient } from './client';
import type { OcrDocumentResult } from './kycAi';
import type { KycStatus } from './user';

export type RegistrationRole = 'FARMER' | 'PARTNER';

export interface RegisterWithKycPayload {
  email: string;
  role: RegistrationRole;
  fullName: string;
  idNumber: string;
  idFrontBase64: string;
  idBackBase64: string;
  selfieBase64: string;
  faceAttemptCount: number;
}

export interface RegisterWithKycResponse {
  userId: string;
  email: string;
  role: RegistrationRole;
  kycStatus: KycStatus;
  message: string;
}

export async function ocrRegistrationCccd(payload: {
  base64: string;
  role: RegistrationRole;
  docType: 'CCCD_FRONT' | 'CCCD_BACK';
}): Promise<OcrDocumentResult> {
  const res = await apiClient.post<OcrDocumentResult>('/auth/register/ocr-cccd', payload);
  return res.data;
}

export async function registerWithKycApi(
  payload: RegisterWithKycPayload,
): Promise<RegisterWithKycResponse> {
  const res = await apiClient.post<RegisterWithKycResponse>('/auth/register', payload);
  return res.data;
}
