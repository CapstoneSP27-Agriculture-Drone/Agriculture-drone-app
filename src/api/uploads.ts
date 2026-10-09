// Anh hien truong (BR05). Nhan asset tu expo-image-picker { uri, name, type }.
import { api, apiBaseUrl } from './client';

export interface ImageAsset {
  uri: string;
  name?: string | null;
  type?: string | null;
}

function imageForm(asset: ImageAsset, fallbackName: string): FormData {
  const form = new FormData();
  // React Native FormData chap nhan object { uri, name, type } thay vi File object cua Web
  form.append('file', {
    uri: asset.uri,
    name: asset.name ?? fallbackName,
    type: asset.type ?? 'image/jpeg',
  } as unknown as Blob);
  return form;
}

/** Anh hien truong -> URL cong khai de dua vao photoUrls cua don. Di qua api() nen tu xoay refresh token khi 401. */
export async function uploadPhoto(asset: ImageAsset): Promise<string> {
  const res = await api<{ url: string }>('/uploads', { method: 'POST', form: imageForm(asset, 'photo.jpg') });
  return resolveUploadUrl(res.url);
}

/**
 * Giay to KYC -> storageKey trong kho RIENG TU, gan voi nguoi tai len. Khong co URL: chi admin xem duoc, qua backend.
 * Gui khoa nay trong `documents` cua POST /partner-registration hoac PUT /partner/me/documents.
 */
export async function uploadKycDocument(asset: ImageAsset): Promise<string> {
  const res = await api<{ storageKey: string }>('/uploads/kyc', { method: 'POST', form: imageForm(asset, 'kyc.jpg') });
  return res.storageKey;
}

/**
 * The pilot BE may return localhost when PUBLIC_BASE_URL is not overridden.
 * On a device/emulator, use the same reachable host as the configured API.
 */
function resolveUploadUrl(url: string): string {
  const apiOrigin = apiBaseUrl.replace(/\/api\/v1\/?$/, '');
  return url.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i, apiOrigin);
}
