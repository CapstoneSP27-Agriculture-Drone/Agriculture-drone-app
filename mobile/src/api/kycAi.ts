import { apiClient } from './client';

export type KycDocType =
  | 'CCCD_FRONT'
  | 'CCCD_BACK'
  | 'PILOT_LICENSE_B'
  | 'DRONE_REG'
  | 'FLIGHT_PERMIT';

export interface OcrDocumentResult {
  is_valid_format: boolean;
  validation_error: string | null;
  ocr_confidence: number;
  document_number: string | null;
  full_name: string | null;
  date_of_birth: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  drone_model: string | null;
  tracking_device_id: string | null;
  permit_area_description: string | null;
}

export interface FaceCompareResult {
  isMatch: boolean;
  similarity: number;
  isBothImgIDCard: boolean;
  reason: string;
}

export interface SubmissionVerificationResponse {
  faceComparison: FaceCompareResult;
  documents: {
    docType: KycDocType;
    storageKey: string;
    ocr: OcrDocumentResult;
  }[];
  overallConfidence: number;
  recommendation: 'RECOMMEND_APPROVE' | 'NEEDS_MANUAL_REVIEW' | 'RECOMMEND_REJECT';
  flags: string[];
}

export async function extractKycDocumentAi(
  storageKey: string,
  expectedDocType: KycDocType,
): Promise<OcrDocumentResult> {
  const res = await apiClient.post<OcrDocumentResult>('/kyc/ai/extract-document', {
    storageKey,
    expectedDocType,
  });
  return res.data;
}

export async function compareKycFacesAi(
  cccdFrontKey: string,
  selfieKey: string,
): Promise<FaceCompareResult> {
  const res = await apiClient.post<FaceCompareResult>('/kyc/ai/compare-faces', {
    cccdFrontKey,
    selfieKey,
  });
  return res.data;
}

export async function verifyKycSubmissionAi(payload: {
  cccdFrontKey: string;
  selfieKey: string;
  additionalDocuments?: { storageKey: string; expectedDocType: KycDocType }[];
}): Promise<SubmissionVerificationResponse> {
  const res = await apiClient.post<SubmissionVerificationResponse>(
    '/kyc/ai/verify-submission',
    payload,
  );
  return res.data;
}
