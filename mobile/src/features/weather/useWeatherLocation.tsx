import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Linking } from 'react-native';
import Toast from 'react-native-toast-message';

import { getCurrentLocationAddress, requestLocationPermission } from './locationService';
import type { WeatherPermissionState, WeatherSnapshot } from './types';
import { fetchWeatherForecast } from './weatherService';

const CACHE_TTL_MS = 10 * 60 * 1_000; // 10 phút

interface WeatherLocationContextValue {
  data: WeatherSnapshot | null;
  isLoading: boolean;
  isRefreshing: boolean;
  permissionState: WeatherPermissionState;
  error: string | null;
  refresh: (options?: { force?: boolean; silent?: boolean }) => Promise<void>;
  openLocationSettings: () => Promise<void>;
}

const WeatherLocationContext = createContext<WeatherLocationContextValue | null>(null);

export function WeatherLocationProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<WeatherSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [permissionState, setPermissionState] = useState<WeatherPermissionState>('undetermined');
  const [error, setError] = useState<string | null>(null);

  const dataRef = useRef<WeatherSnapshot | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);

  dataRef.current = data;

  const refresh = useCallback(
    async (options?: { force?: boolean; silent?: boolean }) => {
      const force = options?.force ?? false;
      const silent = options?.silent ?? false;

      // Return cached data immediately if still fresh and not forced
      const existing = dataRef.current;
      if (!force && existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
        return;
      }

      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      const task = (async () => {
        if (existing) {
          setIsRefreshing(true);
        } else {
          setIsLoading(true);
        }
        setError(null);

        try {
          const perm = await requestLocationPermission();
          setPermissionState(perm);
          if (perm !== 'granted') {
            setError('Chưa cấp quyền vị trí');
            return;
          }

          const location = await getCurrentLocationAddress(force);
          const snapshot = await fetchWeatherForecast(location);
          setData(snapshot);
          setError(null);
        } catch (err) {
          const message =
            err instanceof Error && err.name === 'AbortError'
              ? 'Kết nối thời tiết quá thời gian, vui lòng thử lại.'
              : 'Không thể cập nhật vị trí hoặc thời tiết.';
          setError(message);

          if (!silent) {
            Toast.show({
              type: 'error',
              text1: 'Cập nhật thời tiết thất bại',
              text2: existing ? 'Đang hiển thị dữ liệu gần nhất.' : message,
            });
          }
        } finally {
          setIsLoading(false);
          setIsRefreshing(false);
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = task;
      return task;
    },
    [],
  );

  const openLocationSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
    } catch {
      Toast.show({
        type: 'info',
        text1: 'Không thể mở Cài đặt',
        text2: 'Vui lòng cấp quyền vị trí cho AgriDrone trong Cài đặt thiết bị.',
      });
    }
  }, []);

  const value = useMemo<WeatherLocationContextValue>(
    () => ({
      data,
      isLoading,
      isRefreshing,
      permissionState,
      error,
      refresh,
      openLocationSettings,
    }),
    [data, isLoading, isRefreshing, permissionState, error, refresh, openLocationSettings],
  );

  return (
    <WeatherLocationContext.Provider value={value}>
      {children}
    </WeatherLocationContext.Provider>
  );
}

/**
 * Shared weather + location hook.
 * Automatically triggers an initial load if no fresh cache exists yet.
 */
export function useWeatherLocation(options?: { autoLoad?: boolean }) {
  const ctx = useContext(WeatherLocationContext);
  if (!ctx) {
    throw new Error('useWeatherLocation must be used inside WeatherLocationProvider');
  }

  const autoLoad = options?.autoLoad ?? true;
  const { refresh } = ctx;

  useEffect(() => {
    if (autoLoad) {
      void refresh({ force: false, silent: true });
    }
  }, [autoLoad, refresh]);

  return ctx;
}
