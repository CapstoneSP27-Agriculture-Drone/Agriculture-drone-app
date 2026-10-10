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
