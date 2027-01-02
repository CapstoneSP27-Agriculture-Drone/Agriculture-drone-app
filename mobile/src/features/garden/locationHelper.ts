import * as Location from 'expo-location';
import { Platform } from 'react-native';

import type { GardenAddress } from './types';

/** Quy định của Nominatim yêu cầu app tự khai tên trong mỗi yêu cầu */
const NOMINATIM_USER_AGENT = 'garden-map-app/1.0';

export interface AccurateLocationFix {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
}

export interface PlaceSuggestion {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
}

/**
 * Lấy tọa độ GPS chuẩn nhất bằng cách lắng nghe nhiều mẫu liên tiếp (BestForNavigation)
 * trong tối đa `timeoutMs` ms và giữ lại mẫu có sai số `accuracy` nhỏ nhất (dừng sớm nếu <= 10m).
 */
export async function getBestCurrentLocation(
  timeoutMs = 4500,
): Promise<AccurateLocationFix> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
    return new Promise<AccurateLocationFix>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters:
              typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
                ? Math.round(pos.coords.accuracy)
                : null,
          });
        },
        (err) => reject(err),
        { enableHighAccuracy: true, timeout: timeoutMs + 2000, maximumAge: 0 },
      );
    });
  }

  let best: AccurateLocationFix | null = null;
  const subHolder: { current: Location.LocationSubscription | null } = { current: null };

  try {
    best = await new Promise<AccurateLocationFix | null>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(best);
      };

      const timer = setTimeout(finish, timeoutMs);

      void Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 500,
          distanceInterval: 0,
        },
        (loc) => {
          const acc =
            typeof loc.coords.accuracy === 'number' && Number.isFinite(loc.coords.accuracy)
              ? Math.round(loc.coords.accuracy)
              : null;
          const candidate: AccurateLocationFix = {
            lat: loc.coords.latitude,
            lng: loc.coords.longitude,
            accuracyMeters: acc,
          };
          if (
            !best ||
            (acc != null && (best.accuracyMeters == null || acc < best.accuracyMeters))
          ) {
            best = candidate;
          }
          if (acc != null && acc <= 10) {
            clearTimeout(timer);
            finish();
          }
        },
      )
        .then((sub) => {
          if (settled) {
            sub.remove();
          } else {
            subHolder.current = sub;
          }
        })
        .catch(() => {
          clearTimeout(timer);
          finish();
        });
    });
  } finally {
    subHolder.current?.remove();
  }

  if (best) {
    return best;
  }

  const fallback = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Highest,
  });
  return {
    lat: fallback.coords.latitude,
    lng: fallback.coords.longitude,
    accuracyMeters:
      typeof fallback.coords.accuracy === 'number' && Number.isFinite(fallback.coords.accuracy)
        ? Math.round(fallback.coords.accuracy)
        : null,
  };
}

/**
 * Tìm kiếm nhanh địa danh xã / huyện / tỉnh tại Việt Nam qua OpenStreetMap Nominatim
 * để bay bản đồ vệ tinh tới đúng khu vực ruộng mà không phụ thuộc GPS trong nhà.
 */
export async function searchVietnamPlaces(
  query: string,
  options: { signal?: AbortSignal; settlementsOnly?: boolean } = {},
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&accept-language=vi&limit=5&q=${encodeURIComponent(trimmed)}` +
    (options.settlementsOnly ? '&featureType=settlement' : '');
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      // Nominatim trả 403 cho User-Agent mặc định của thư viện mạng; trình duyệt thì tự gửi tên của nó
      ...(Platform.OS === 'web' ? {} : { 'User-Agent': NOMINATIM_USER_AGENT }),
    },
    signal: options.signal,
  });
  if (!res.ok) {
    if (__DEV__) console.warn(`Nominatim từ chối tra địa chỉ: HTTP ${res.status}`);
    return [];
  }
  const rows = (await res.json()) as {
    place_id?: number | string;
    name?: string;
    display_name?: string;
    lat?: string;
    lon?: string;
  }[];

  return rows
    .map((r, idx) => {
      const lat = Number(r.lat);
      const lng = Number(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const full = (r.display_name ?? '').trim();
      const firstComma = full.indexOf(',');
      const title = (r.name && r.name.trim()) || (firstComma > 0 ? full.slice(0, firstComma) : full);
      const subtitle = firstComma > 0 ? full.slice(firstComma + 1).trim() : '';
      return {
        id: String(r.place_id ?? idx),
        title,
        subtitle,
        lat,
        lng,
      };
    })
    .filter((item): item is PlaceSuggestion => item !== null);
}

/** Bỏ dấu, bỏ chữ chỉ cấp hành chính ("Xã", "Tỉnh"...) để so tên địa danh. */
function placeKey(raw: string): string {
  const key = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(tinh|thanh pho|tp|xa|phuong|thi tran|dac khu) /, '');
  return /^(hcm|tphcm|sai gon)$/.test(key) ? 'ho chi minh' : key;
}

/** Nominatim có thể trả nơi gần giống tên: chỉ nhận khi đúng cả xã lẫn tỉnh, để không đưa khách tới sai chỗ. */
function matchesAddress(place: PlaceSuggestion, address: GardenAddress): boolean {
  const parts = [place.title, ...place.subtitle.split(',')].map(placeKey);
  return parts.includes(placeKey(address.commune)) && parts.includes(placeKey(address.province));
}

/**
 * Tìm vị trí vườn theo địa chỉ khách nhập. Bản đồ thường thiếu tên ấp nên không thấy thì thử lại với xã + tỉnh.
 * Trả null khi không tìm thấy, mất mạng hoặc quá thời gian: khách sẽ dùng GPS hoặc tự kéo bản đồ.
 */
export async function locateGardenAddress(
  address: GardenAddress,
  timeoutMs = 10_000,
): Promise<{ lat: number; lng: number; zoom: number } | null> {
  const { province, commune, hamlet } = address;
  const attempts = [
    { query: `${hamlet}, ${commune}, ${province}`, zoom: 16 },
    { query: `${commune}, ${province}`, zoom: 14 },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (const [index, { query, zoom }] of attempts.entries()) {
      if (index > 0) {
        // Nominatim chỉ cho tối đa 1 yêu cầu mỗi giây
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      const places = await searchVietnamPlaces(query, {
        signal: controller.signal,
        settlementsOnly: true,
      });
      const found = places.find((place) => matchesAddress(place, address));
      if (found) {
        return { lat: found.lat, lng: found.lng, zoom };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
