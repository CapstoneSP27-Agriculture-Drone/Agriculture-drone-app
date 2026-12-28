import * as Location from 'expo-location';
import { Platform } from 'react-native';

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
export async function searchVietnamPlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&accept-language=vi&limit=5&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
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
