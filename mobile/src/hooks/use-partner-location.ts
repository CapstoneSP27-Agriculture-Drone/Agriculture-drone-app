import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';

import { updateLocation } from '../api/partner';

// Vi tri cua tho: BE dung de chon tho gan khach va tinh phi di chuyen (RB-23). Ban trien khai dung GPS that.
// Khi test hai app tren MOT may, dat EXPO_PUBLIC_PARTNER_GPS=off de khong ghi de vi tri da dang ky cua tho.
export const PARTNER_GPS_ENABLED = process.env.EXPO_PUBLIC_PARTNER_GPS !== 'off';

/** Gui vi tri moi ~60 giay khi tho dang truc: du moi cho DISPATCH_LOCATION_MAX_AGE phia BE (khuyen nghi 5 phut). */
export const LOCATION_PING_MS = 60_000;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Vi tri GPS hien tai, hoac null khi tat / bi tu choi quyen / loi. Khong bao gio nem loi. */
export async function currentPartnerPosition(): Promise<LatLng | null> {
  if (!PARTNER_GPS_ENABLED) return null;
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return null;
  }
}

/** Accept must not wait indefinitely for a GPS fix. The server can use its saved partner position. */
export async function currentPartnerPositionForAccept(maxWaitMs = 1500): Promise<LatLng | null> {
  if (!PARTNER_GPS_ENABLED) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const locate = async (): Promise<LatLng | null> => {
    try {
      // Permissions are requested when going online, not while an offer is expiring.
      const permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== 'granted') return null;
      const cached = await Location.getLastKnownPositionAsync({ maxAge: 15_000, requiredAccuracy: 100 })
        .catch(() => null);
      const position = cached ?? await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayShowUserSettingsDialog: false,
      });
      return { lat: position.coords.latitude, lng: position.coords.longitude };
    } catch {
      return null;
    }
  };
  try {
    return await Promise.race([
      locate(),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), maxWaitMs); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Gui vi tri dinh ky khi `online`; chi chay luc app dang mo. */
export function usePartnerLocationPing(online: boolean): void {
  useEffect(() => {
    if (!online || !PARTNER_GPS_ENABLED) return;
    let stopped = false;
    const ping = async () => {
      if (AppState.currentState !== 'active') return;
      const pos = await currentPartnerPosition();
      if (pos && !stopped) updateLocation(pos.lat, pos.lng).catch(() => {});
    };
    void ping();
    const id = setInterval(() => void ping(), LOCATION_PING_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [online]);
}
