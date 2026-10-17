// API client dung chung — diem cam backend.
// Xac thuc bang JWT: access token GIU TRONG BO NHO (RAM), chi refresh token luu ben (expo-secure-store).
import * as SecureStore from 'expo-secure-store';

// ── Base URL ────────────────────────────────────────────────────────────────
// Expo expose bien co tien to EXPO_PUBLIC_ ra client (tuong duong VITE_).
// Tren Android Emulator dung http://10.0.2.2:8080; thiet bi that dung IP LAN hoac domain Render.
const BASE_URL: string =
  (process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8080/api/v1').replace(/\/$/, '');

export const apiConfigured: boolean = !!process.env.EXPO_PUBLIC_API_BASE_URL;
export const apiBaseUrl = BASE_URL;

// ── Token storage (expo-secure-store) ─────────────────────────────────────
const RT_KEY = 'fixgo.rt';

// Access token chi o RAM, khong luu disk
let accessToken: string | null = null;
// Refresh token duoc nap tu SecureStore khi khoi dong (xem initTokens)
let refreshToken: string | null = null;

/** Goi 1 lan khi app khoi dong de nap refresh token tu secure storage. */
export async function initTokens(): Promise<void> {
  try {
    refreshToken = await SecureStore.getItemAsync(RT_KEY);
  } catch {
    refreshToken = null;
  }
}

export const hasStoredSession = (): boolean => !!refreshToken;

export const setTokens = async (access: string | null, refresh: string | null): Promise<void> => {
  accessToken = access;
  refreshToken = refresh;
  try {
    if (refresh) {
      await SecureStore.setItemAsync(RT_KEY, refresh);
    } else {
      await SecureStore.deleteItemAsync(RT_KEY);
    }
  } catch {
    // Bo qua neu SecureStore khong kha dung (may ao khong co secure enclave)
  }
};

export const setAccessToken = (token: string | null): void => { accessToken = token; };
export const getAccessToken = (): string | null => accessToken;
export const getRefreshToken = (): string | null => refreshToken;

// ── Error types ─────────────────────────────────────────────────────────────
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let onUnauthorized: (() => void) | null = null;
export const setOnUnauthorized = (fn: () => void): void => { onUnauthorized = fn; };

// ── Fetch helpers ────────────────────────────────────────────────────────────
export interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Tai file (multipart). Khong dat Content-Type de RN tu them boundary. */
  form?: FormData;
  auth?: boolean; // mac dinh true
}

async function rawFetch(path: string, options: ApiOptions): Promise<Response> {
  const { body, form, auth = true, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    ...(form ? {} : { 'Content-Type': 'application/json' }),
    ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(headers as Record<string, string> | undefined),
  };
  if (form) {
    // Tuyệt đối không đặt Content-Type thủ công khi gửi FormData để React Native tự sinh boundary chuẩn
    delete mergedHeaders['Content-Type'];
    delete mergedHeaders['content-type'];
  }
  return fetch(`${BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  if (!refreshToken) return false;
  refreshing ??= (async () => {
    try {
      const res = await rawFetch('/auth/refresh', {
        method: 'POST',
        auth: false,
        body: { refreshToken },
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { accessToken: string; refreshToken: string };
      await setTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  if (options.auth !== false && !accessToken && refreshToken) {
    await tryRefresh();
  }

  let res: Response;
  try {
    res = await rawFetch(path, options);
  } catch {
    // Neu token het han khi dang stream body lon (FormData/Base64), Tomcat co the dong ket noi som
    // lam fetch nem TypeError thay vi tra 401. Thu refresh token 1 lan roi goi lai.
    if (options.auth !== false && refreshToken && (await tryRefresh())) {
      try {
        res = await rawFetch(path, options);
      } catch {
        throw new ApiError(
          0,
          `Không kết nối được máy chủ (${BASE_URL}). Vui lòng kiểm tra mạng và thử lại.`,
          'NETWORK',
        );
      }
    } else {
      throw new ApiError(
        0,
        `Không kết nối được máy chủ (${BASE_URL}). Vui lòng kiểm tra mạng và thử lại.`,
        'NETWORK',
      );
    }
  }

  if (res.status === 401 && options.auth !== false) {
    if (await tryRefresh()) {
      try {
        res = await rawFetch(path, options);
      } catch {
        throw new ApiError(
          0,
          `Không kết nối được máy chủ (${BASE_URL}). Vui lòng kiểm tra mạng và thử lại.`,
          'NETWORK',
        );
      }
    }
    if (res.status === 401) {
      await setTokens(null, null);
      onUnauthorized?.();
      throw new ApiError(401, 'Phiên đăng nhập đã hết hạn.', 'UNAUTHORIZED');
    }
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => undefined)) as
      | { code?: string; message?: string; fieldErrors?: Record<string, string> }
      | undefined;
    const detail = errBody?.fieldErrors
      ? ' ' + Object.values(errBody.fieldErrors).join('; ')
      : '';
    throw new ApiError(
      res.status,
      (errBody?.message ?? `Yeu cau that bai (${res.status}).`) + detail,
      errBody?.code,
      errBody,
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
