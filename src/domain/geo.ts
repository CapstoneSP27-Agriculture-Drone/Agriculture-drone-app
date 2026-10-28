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

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new GeoError('timeout', 'Het thoi gian cho dinh vi.')), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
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
    // Khong de promise treo vo han khi khong co GPS fix: timeout 15s, fallback last-known.
    const pos = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: true }),
      15_000,
    ).catch(async (err) => {
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) return last;
      throw err;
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
  district?: string;
  town?: string;
  city?: string;
  county?: string;
  state?: string;
}

const NOMINATIM_USER_AGENT = 'FixGoApp/1.0 (contact@fixgo.com)';
const GEOCODE_TIMEOUT_MS = 8_000;

const clean = (v?: string | null): string => (v ?? '').trim();
const join = (parts: (string | undefined | null)[]): string =>
  parts.map(clean).filter((p) => p.length > 0).join(', ');

/** Ghep dia chi tieng Viet tu Nominatim: "123 Duong X, Phuong Y, Quan Z, Thanh pho". */
function formatAddress(a: NominatimAddress, fallback: string): string {
  const street = [a.house_number, a.road].map(clean).filter(Boolean).join(' ');
  const ward = a.quarter || a.suburb || a.neighbourhood;
  const district = a.city_district || a.district || a.county;
  const city = a.city || a.town || a.state;
  const result = join([street, ward, district, city]);
  return result || fallback;
}

/** Lop 1 chi hop le khi co ten duong; iOS hay tra ve moi `name`/`city` khi bi rate limit. */
function formatNativeAddress(a: Location.LocationGeocodedAddress): string | null {
  const street = [a.streetNumber, a.street].map(clean).filter(Boolean).join(' ');
  if (!street) return null;
  const city = a.city || a.subregion || a.region;
  return join([street, a.district, city]) || null;
}

/** Lop 1: expo-location (geocoder cua thiet bi). Khong bao gio nem loi. */
async function reverseGeocodeNative(lat: number, lng: number): Promise<string | null> {
  try {
    const results = await withTimeout(
      Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }),
      GEOCODE_TIMEOUT_MS,
    );
    if (!Array.isArray(results) || results.length === 0) return null;
    for (const r of results) {
      const text = formatNativeAddress(r);
      if (text) return text;
    }
    return null;
  } catch {
    return null;
  }
}

/** Lop 2: OpenStreetMap Nominatim. Khong bao gio nem loi. */
async function reverseGeocodeNominatim(lat: number, lng: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEOCODE_TIMEOUT_MS);
  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}` +
      `&zoom=18&addressdetails=1&accept-language=vi`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': NOMINATIM_USER_AGENT, Referer: 'https://www.openstreetmap.org' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { display_name?: string; address?: NominatimAddress };
    if (data.address) {
      const text = formatAddress(data.address, clean(data.display_name));
      return text || null;
    }
    return clean(data.display_name) || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Doi toa do thanh dia chi, 2 lop du phong:
 *  1) expo-location reverseGeocodeAsync (mien phi, tren thiet bi)
 *  2) OpenStreetMap Nominatim neu lop 1 loi / rong / khong co ten duong.
 * Tra ve null chi khi ca hai deu that bai.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const native = await reverseGeocodeNative(lat, lng);
  if (native) return native;
  return reverseGeocodeNominatim(lat, lng);
}