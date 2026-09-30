// Dinh vi nguoi dung — dung expo-location (thay navigator.geolocation cua web).
// Quyen duoc xin truoc khi goi getCurrentPosition.
import * as Location from 'expo-location';

export interface Coords {
  lat: number;
  lng: number;
  accuracy: number;
}

/** Vi tri mau (Lang DH Thu Duc) — dung khi khach tu choi quyen hoac may khong ho tro dinh vi. */
export const PILOT_FALLBACK: Coords = { lat: 10.87, lng: 106.803, accuracy: 0 };

export type GeoErrorKind = 'unsupported' | 'denied' | 'unavailable' | 'timeout';

export class GeoError extends Error {
  constructor(
    public kind: GeoErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'GeoError';
  }
}

/**
 * Xin quyen va lay vi tri hien tai voi do chinh xac cao.
 * Reject bang GeoError de tang tren phan biet "bi tu choi" vs "loi khac".
 */
export async function getCurrentPosition(): Promise<Coords> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new GeoError('denied', 'Quyen dinh vi bi tu choi.');
  }
  try {
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? 0,
    };
  } catch (e) {
    throw new GeoError('unavailable', 'Khong lay duoc vi tri: ' + String(e));
  }
}

interface NominatimAddress {
  house_number?: string;
  road?: string;
  quarter?: string;
  suburb?: string;
  neighbourhood?: string;
  city_district?: string;
  town?: string;
  city?: string;
  county?: string;
  state?: string;
}

function formatAddress(a: NominatimAddress, fallback: string): string {
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const ward = a.quarter || a.suburb || a.neighbourhood || a.city_district;
  const city = a.city || a.town || a.county || a.state;
  const parts = [street, ward, city].filter((p): p is string => !!p && p.trim().length > 0);
  return parts.length > 0 ? parts.join(', ') : fallback;
}

function formatNativeAddress(a: Location.LocationGeocodedAddress): string | null {
  const street = [a.streetNumber, a.street].filter(Boolean).join(' ');
  const city = a.city || a.subregion || a.region;
  const parts = [street || a.name, a.district, city].filter(
    (part): part is string => !!part && part.trim().length > 0,
  );
  return parts.length > 0 ? parts.join(', ') : null;
}

/**
 * Doi toa do thanh ten dia chi (reverse geocode) qua OpenStreetMap Nominatim.
 * Tra ve null neu loi/khong co mang.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const nativeResults = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const nativeAddress = nativeResults[0] ? formatNativeAddress(nativeResults[0]) : null;
    if (nativeAddress) return nativeAddress;
  } catch {
    // Một số simulator/web runtime không có native geocoder; dùng fallback bên dưới.
  }

  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}` +
      `&zoom=18&addressdetails=1&accept-language=vi`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as { display_name?: string; address?: NominatimAddress };
    if (data.address) return formatAddress(data.address, data.display_name ?? '');
    return data.display_name ?? null;
  } catch {
    return null;
  }
}
