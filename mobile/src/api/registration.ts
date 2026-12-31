import { apiClient } from './client';
import type { OcrDocumentResult } from './kycAi';
import type { KycStatus } from './user';

export type RegistrationRole = 'FARMER' | 'PARTNER';

export interface RegisterWithKycPayload {
  email: string;
  role: RegistrationRole;
  phone: string;
  fullName: string;
  idNumber: string;
  idFrontBase64: string;
  idBackBase64: string;
  selfieBase64: string;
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

export interface VerifyFaceResponse {
  status: 'RETRY' | 'PASSED' | 'MANUAL_REVIEW';
  remainingAttempts: number;
  message: string;
}

/** Compares the selfie with the CCCD photo as soon as it is taken; the server counts the attempts. */
export async function verifyRegistrationFace(payload: {
  role: RegistrationRole;
  fullName: string;
  idNumber: string;
  idFrontBase64: string;
  selfieBase64: string;
}): Promise<VerifyFaceResponse> {
  const res = await apiClient.post<VerifyFaceResponse>('/auth/register/verify-face', payload);
  return res.data;
}

export async function registerWithKycApi(
  payload: RegisterWithKycPayload,
): Promise<RegisterWithKycResponse> {
  const res = await apiClient.post<RegisterWithKycResponse>('/auth/register', payload);
  return res.data;
}
