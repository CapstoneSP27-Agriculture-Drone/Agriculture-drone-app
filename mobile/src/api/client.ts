import axios from 'axios';

import { supabase } from '../lib/supabase';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080/api/v1').replace(/\/$/, '');

export const apiConfigured = Boolean(process.env.EXPO_PUBLIC_API_URL);
export const apiBaseUrl = API_URL;

export const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(async (config) => {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Proceed without Bearer token if session lookup fails
  }
  return config;
});
