import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchKycSignedUrl } from '../../api/partner';

const STORAGE_KEY = 'agridrone:kyc-preview-uri-map:v1';
const MAX_ENTRIES = 60;
const SIGNED_URL_CACHE_MS = 45 * 60 * 1000; // 45 minutes (backend issues 60-minute TTL)

type PreviewMap = Record<string, string>;

let memoryCache: PreviewMap | null = null;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

async function loadMap(): Promise<PreviewMap> {
  if (memoryCache) {
    return memoryCache;
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryCache = {};
      return memoryCache;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      memoryCache = { ...(parsed as PreviewMap) };
      return memoryCache;
    }
  } catch {
    // Ignore storage read errors and fall back to empty map
  }
  memoryCache = {};
  return memoryCache;
}

export async function saveKycPreviewUri(storageKey: string, localUri: string): Promise<void> {
  const key = storageKey.trim();
  const uri = localUri.trim();
  if (!key || !uri) return;

  const map = await loadMap();
  map[key] = uri;

  // Trim oldest entries if map grows too large
  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) {
    const excess = keys.length - MAX_ENTRIES;
    for (let i = 0; i < excess; i += 1) {
      delete map[keys[i]];
    }
  }

  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Non-critical cache failure
  }
}

export async function resolveKycPreviewUri(remoteValue?: string | null): Promise<string | null> {
  const trimmed = remoteValue?.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('file://') || trimmed.startsWith('data:')) {
    return trimmed;
  }

  const map = await loadMap();
  const cachedLocal = map[trimmed];
  if (cachedLocal) {
    return cachedLocal;
  }

  const cachedSigned = signedUrlCache.get(trimmed);
  if (cachedSigned && cachedSigned.expiresAt > Date.now()) {
    return cachedSigned.url;
  }

  try {
    const signedUrl = await fetchKycSignedUrl(trimmed);
    if (signedUrl) {
      signedUrlCache.set(trimmed, {
        url: signedUrl,
        expiresAt: Date.now() + SIGNED_URL_CACHE_MS,
      });
      return signedUrl;
    }
  } catch {
    // Graceful fallback if offline or key not found yet
  }

  return null;
}
