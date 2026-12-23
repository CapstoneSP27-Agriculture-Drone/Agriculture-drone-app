import axios, { type InternalAxiosRequestConfig } from 'axios';

import { supabase } from '../lib/supabase';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080/api/v1').replace(/\/$/, '');

export const apiConfigured = Boolean(process.env.EXPO_PUBLIC_API_URL);
export const apiBaseUrl = API_URL;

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
  (response) => response,
  async (error: unknown) => {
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
