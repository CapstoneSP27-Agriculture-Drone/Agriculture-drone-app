// Anh hien truong (BR05). Nhan asset tu expo-image-picker { uri, name, type }.
import { ApiError, apiBaseUrl, getAccessToken } from './client';

export interface ImageAsset {
  uri: string;
  name?: string | null;
  type?: string | null;
}

export async function uploadPhoto(asset: ImageAsset): Promise<string> {
  const form = new FormData();
  // React Native FormData chap nhan object { uri, name, type } thay vi File object cua Web
  form.append('file', {
    uri: asset.uri,
    name: asset.name ?? 'photo.jpg',
    type: asset.type ?? 'image/jpeg',
  } as unknown as Blob);

  const token = getAccessToken();
  const res = await fetch(`${apiBaseUrl}/uploads`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => undefined)) as
      | { code?: string; message?: string }
      | undefined;
    throw new ApiError(
      res.status,
      body?.message ?? `Tai anh that bai (${res.status}).`,
      body?.code,
      body,
    );
  }
  return resolveUploadUrl(((await res.json()) as { url: string }).url);
}

/**
 * The pilot BE may return localhost when PUBLIC_BASE_URL is not overridden.
 * On a device/emulator, use the same reachable host as the configured API.
 */
function resolveUploadUrl(url: string): string {
  const apiOrigin = apiBaseUrl.replace(/\/api\/v1\/?$/, '');
  return url.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i, apiOrigin);
}
