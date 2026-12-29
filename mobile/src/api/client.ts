import axios, { type InternalAxiosRequestConfig } from 'axios';

import { supabase } from '../lib/supabase';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080/api/v1').replace(/\/$/, '');

export const apiConfigured = Boolean(process.env.EXPO_PUBLIC_API_URL);
export const apiBaseUrl = API_URL;

let serverClockOffsetMs = 0;

export function syncServerClockFromDateHeader(dateHeader?: string | null): void {
  if (!dateHeader || typeof dateHeader !== 'string') return;
  const serverMs = Date.parse(dateHeader);
  if (!Number.isNaN(serverMs)) {
    serverClockOffsetMs = serverMs - Date.now();
  }
}

export function getEstimatedServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

function readDateHeader(headers: unknown): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const record = headers as { get?: (name: string) => unknown; date?: unknown; Date?: unknown };
  if (typeof record.get === 'function') {
    const val = record.get('date');
    if (typeof val === 'string') return val;
  }
  if (typeof record.date === 'string') return record.date;
  if (typeof record.Date === 'string') return record.Date;
  return null;
}

export const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 20_000,
});

async function resolveFreshAccessToken(forceRefresh = false): Promise<string | null> {
  try {
    if (forceRefresh) {
      const { data } = await supabase.auth.refreshSession();
      return data.session?.access_token ?? null;
    }
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) {
      return null;
    }
    if (session.expires_at && session.expires_at * 1000 < Date.now() + 30_000) {
      const refreshed = await supabase.auth.refreshSession();
      return refreshed.data.session?.access_token ?? session.access_token;
    }
    return session.access_token;
  } catch {
    return null;
  }
}

apiClient.interceptors.request.use(async (config) => {
  const token = await resolveFreshAccessToken(false);
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }

  // Let React Native / Axios generate the multipart boundary when uploading FormData
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    config.headers.delete('Content-Type');
  } else if (!config.headers.has('Content-Type')) {
    config.headers.set('Content-Type', 'application/json');
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    syncServerClockFromDateHeader(readDateHeader(response.headers));
    return response;
  },
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      syncServerClockFromDateHeader(readDateHeader(error.response?.headers));
    }
    if (axios.isAxiosError(error) && error.response?.status === 401 && error.config) {
      const cfg = error.config as InternalAxiosRequestConfig & { _retried?: boolean };
      if (!cfg._retried) {
        cfg._retried = true;
        const freshToken = await resolveFreshAccessToken(true);
        if (freshToken) {
          cfg.headers.set('Authorization', `Bearer ${freshToken}`);
          return apiClient(cfg);
        }
      }
    }
    return Promise.reject(error);
  },
);
