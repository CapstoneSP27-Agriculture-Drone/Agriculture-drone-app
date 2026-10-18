// Anh hien truong (BR05). Nhan asset tu expo-image-picker { uri, name, type }.
import { api, apiBaseUrl } from './client';

export interface ImageAsset {
  uri: string;
  name?: string | null;
  type?: string | null;
  base64?: string | null;
}

function normalizeMimeAndExt(rawType?: string | null, rawName?: string | null, uri?: string): { mime: string; ext: string } {
  const lowerType = (rawType ?? '').toLowerCase().trim();
  const source = `${rawName ?? ''} ${uri ?? ''}`.toLowerCase();

  if (lowerType.includes('png') || /\.png(\?|$)/.test(source)) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (lowerType.includes('webp') || /\.webp(\?|$)/.test(source)) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  if (lowerType.includes('heic') || lowerType.includes('heif') || /\.(heic|heif)(\?|$)/.test(source)) {
    return { mime: 'image/heic', ext: 'heic' };
  }
  return { mime: 'image/jpeg', ext: 'jpg' };
}

function sanitizeAsciiFileName(rawName: string | null | undefined, prefix: string, ext: string): string {
  if (rawName) {
    const base = rawName.replace(/\.[^.]+$/, '');
    const ascii = base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    if (ascii.length > 0) {
      return `${ascii.slice(0, 40)}.${ext}`;
    }
  }
  return `${prefix}_${Date.now()}.${ext}`;
}

/**
 * Đọc file cục bộ (file:// hoặc content://) sang chuỗi Base64 bằng FileReader của React Native
 * trong trường hợp ImageAsset chưa có sẵn trường base64.
 */
async function resolveBase64(asset: ImageAsset): Promise<string | null> {
  if (asset.base64 && asset.base64.length > 0) {
    return asset.base64;
  }
  if (typeof FileReader === 'undefined') {
    return null;
  }
  try {
    const res = await fetch(asset.uri);
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const comma = result.indexOf(',');
        const encoded = comma >= 0 ? result.slice(comma + 1) : result;
        resolve(encoded.length > 0 ? encoded : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function imageForm(asset: ImageAsset, fallbackPrefix: string): FormData {
  const form = new FormData();
  const { mime, ext } = normalizeMimeAndExt(asset.type, asset.name, asset.uri);
  const safeName = sanitizeAsciiFileName(asset.name, fallbackPrefix, ext);
  const safeUri =
    asset.uri.startsWith('file://') ||
    asset.uri.startsWith('content://') ||
    asset.uri.startsWith('ph://') ||
    asset.uri.startsWith('http://') ||
    asset.uri.startsWith('https://') ||
    asset.uri.startsWith('data:')
      ? asset.uri
      : `file://${asset.uri}`;

  form.append('file', {
    uri: safeUri,
    name: safeName,
    type: mime,
  } as unknown as Blob);
  return form;
}

/** Anh hien truong -> URL cong khai de dua vao photoUrls cua don. Di qua api() nen tu xoay refresh token khi 401. */
export async function uploadPhoto(asset: ImageAsset): Promise<string> {
  const base64 = await resolveBase64(asset);
  if (base64) {
    try {
      const res = await api<{ url: string }>('/uploads', { method: 'POST', body: { base64 } });
      return resolveUploadUrl(res.url);
    } catch {
      // Fallback sang multipart/form-data neu server chua ho tro JSON upload
    }
  }
  const res = await api<{ url: string }>('/uploads', { method: 'POST', form: imageForm(asset, 'photo') });
  return resolveUploadUrl(res.url);
}

/**
 * Giay to KYC -> storageKey trong kho RIENG TU, gan voi nguoi tai len. Khong co URL: chi admin xem duoc, qua backend.
 * Gui khoa nay trong `documents` cua POST /partner-registration hoac PUT /partner/me/documents.
 */
export async function uploadKycDocument(asset: ImageAsset): Promise<string> {
  const base64 = await resolveBase64(asset);
  if (base64) {
    try {
      const res = await api<{ storageKey: string }>('/uploads/kyc', { method: 'POST', body: { base64 } });
      return res.storageKey;
    } catch {
      // Fallback sang multipart/form-data neu server chua ho tro JSON upload
    }
  }
  const res = await api<{ storageKey: string }>('/uploads/kyc', { method: 'POST', form: imageForm(asset, 'kyc') });
  return res.storageKey;
}

/**
 * Chuẩn hóa URL ảnh đính kèm để hiển thị được trên mọi thiết bị (máy thật, máy ảo, mạng LAN hoặc Render):
 * - Nếu là đường dẫn tương đối (/uploads/... hoặc /api/v1/uploads/...) -> nối với apiOrigin hiện tại.
 * - Nếu URL chứa /uploads/... nhưng đang trỏ tới localhost, 127.0.0.1, 10.0.2.2 hoặc IP LAN khác -> tự động
 *   thay thế bằng apiOrigin hiện tại của thiết bị đang mở app.
 * - Giữ nguyên các URL đám mây (Supabase Storage, Cloudinary...) hoặc URI cục bộ khi xem trước (file://, data:).
 */
export function resolveImageUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('ph://')
  ) {
    return trimmed;
  }

  const apiOrigin = apiBaseUrl.replace(/\/api\/v1\/?$/i, '');

  // Đường dẫn tương đối bắt đầu bằng /
  if (trimmed.startsWith('/')) {
    const cleanPath = trimmed.replace(/^\/api\/v1(?=\/uploads\/)/i, '');
    return `${apiOrigin}${cleanPath}`;
  }

  // Mọi URL trỏ vào thư mục /uploads/... của Backend đều được đồng bộ về apiOrigin hiện tại của máy đang chạy
  const uploadsMatch = trimmed.match(/^https?:\/\/[^/]+(?:\/api\/v1)?(\/uploads\/.+)$/i);
  if (uploadsMatch?.[1]) {
    return `${apiOrigin}${uploadsMatch[1]}`;
  }

  return trimmed.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1|10\.0\.2\.2)(?::\d+)?/i, apiOrigin);
}

export function resolveImageUrls(urls?: (string | null | undefined)[] | null): string[] {
  if (!Array.isArray(urls)) return [];
  const result: string[] = [];
  for (const u of urls) {
    const resolved = resolveImageUrl(u);
    if (resolved) result.push(resolved);
  }
  return result;
}

function resolveUploadUrl(url: string): string {
  return resolveImageUrl(url) ?? url;
}

