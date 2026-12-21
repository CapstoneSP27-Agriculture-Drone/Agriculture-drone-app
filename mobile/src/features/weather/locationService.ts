import * as Location from 'expo-location';

import type { LocationAddress, WeatherPermissionState } from './types';

const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';
const NOMINATIM_USER_AGENT = 'AgriDroneApp/1.0';
const NOMINATIM_MIN_INTERVAL_MS = 1_100;
const GEOCODE_CACHE_TTL_MS = 30 * 60 * 1_000;
const FETCH_TIMEOUT_MS = 8_000;

interface CachedAddress {
  address: LocationAddress;
  cachedAt: number;
}

const addressCache = new Map<string, CachedAddress>();
let lastNominatimCallAt = 0;

function coordKey(lat: number, lon: number): string {
  // ~110m precision grid so minor GPS jitter hits the same cache entry
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function cleanPart(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || /^unnamed/i.test(trimmed)) return null;
  return trimmed;
}

function formatShortAddress(areaRaw?: string | null, streetRaw?: string | null): string | null {
  const area = cleanPart(areaRaw);
  const street = cleanPart(streetRaw);
  if (area && street) {
    if (area.toLowerCase() === street.toLowerCase()) return area;
    if (street.toLowerCase().includes(area.toLowerCase())) return street;
    return `${area} · ${street}`;
  }
  return area ?? street ?? null;
}

function buildStreetFromExpo(place: Location.LocationGeocodedAddress): string | null {
  const streetNumber = cleanPart(place.streetNumber);
  const street = cleanPart(place.street);
  const name = cleanPart(place.name);

  if (streetNumber && street) {
    return street.startsWith(streetNumber) ? street : `${streetNumber} ${street}`;
  }
  if (street) return street;
  // Avoid using raw plus-codes like "VW2X+5H" as street names
  if (name && !/^[A-Z0-9]{4,}\+[A-Z0-9]{2,}$/i.test(name)) {
    return name;
  }
  return null;
}

interface NominatimResponse {
  display_name?: string;
  address?: {
    house_number?: string;
    road?: string;
    residential?: string;
    hamlet?: string;
    quarter?: string;
    neighbourhood?: string;
    suburb?: string;
    village?: string;
    town?: string;
    city_district?: string;
    county?: string;
    city?: string;
    state?: string;
  };
}

async function reverseGeocodeWithNominatim(lat: number, lon: number): Promise<string | null> {
  const now = Date.now();
  const waitMs = NOMINATIM_MIN_INTERVAL_MS - (now - lastNominatimCallAt);
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastNominatimCallAt = Date.now();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `${NOMINATIM_ENDPOINT}?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&format=jsonv2&accept-language=vi`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const data = (await response.json()) as NominatimResponse;
    const addr = data.address;
    if (!addr) return null;

    const area =
      cleanPart(addr.suburb) ??
      cleanPart(addr.quarter) ??
      cleanPart(addr.village) ??
      cleanPart(addr.town) ??
      cleanPart(addr.city_district) ??
      cleanPart(addr.county) ??
      cleanPart(addr.city) ??
      cleanPart(addr.state);

    const houseNumber = cleanPart(addr.house_number);
    const road = cleanPart(addr.road) ?? cleanPart(addr.residential) ?? cleanPart(addr.hamlet) ?? cleanPart(addr.neighbourhood);
    const street = houseNumber && road ? `${houseNumber} ${road}` : road;

    return formatShortAddress(area, street);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function requestLocationPermission(): Promise<WeatherPermissionState> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.status === Location.PermissionStatus.GRANTED) {
    return 'granted';
  }
  if (!current.canAskAgain && current.status === Location.PermissionStatus.DENIED) {
    return 'denied_forever';
  }

  const requested = await Location.requestForegroundPermissionsAsync();
  if (requested.status === Location.PermissionStatus.GRANTED) {
    return 'granted';
  }
  return requested.canAskAgain ? 'denied' : 'denied_forever';
}

export async function getCurrentLocationAddress(forceRefresh = false): Promise<LocationAddress> {
  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  const { latitude, longitude } = position.coords;
  const key = coordKey(latitude, longitude);
  const cached = addressCache.get(key);

  if (!forceRefresh && cached && Date.now() - cached.cachedAt < GEOCODE_CACHE_TTL_MS) {
    return {
      ...cached.address,
      latitude,
      longitude,
    };
  }

  // 1. Primary: expo-location reverseGeocodeAsync (permission already granted above)
  let expoArea: string | null = null;
  let expoStreet: string | null = null;
  try {
    const results = await Location.reverseGeocodeAsync({ latitude, longitude });
    const first = results[0];
    if (first) {
      expoArea = cleanPart(first.district) ?? cleanPart(first.subregion) ?? cleanPart(first.city) ?? cleanPart(first.region);
      expoStreet = buildStreetFromExpo(first);
    }
  } catch {
    // Fall through to Nominatim
  }

  const expoFormatted = formatShortAddress(expoArea, expoStreet);
  if (expoArea && expoStreet && expoFormatted) {
    const resolved: LocationAddress = {
      latitude,
      longitude,
      formattedAddress: expoFormatted,
      source: 'expo',
    };
    addressCache.set(key, { address: resolved, cachedAt: Date.now() });
    return resolved;
  }

  // 2. Fallback: OpenStreetMap Nominatim when ward/district or street is missing
  const nominatimFormatted = await reverseGeocodeWithNominatim(latitude, longitude);
  if (nominatimFormatted) {
    const resolved: LocationAddress = {
      latitude,
      longitude,
      formattedAddress: nominatimFormatted,
      source: 'nominatim',
    };
    addressCache.set(key, { address: resolved, cachedAt: Date.now() });
    return resolved;
  }

  // 3. Partial expo address or raw coordinates fallback
  const fallback: LocationAddress = {
    latitude,
    longitude,
    formattedAddress: expoFormatted ?? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
    source: expoFormatted ? 'expo' : 'coordinates',
  };
  addressCache.set(key, { address: fallback, cachedAt: Date.now() });
  return fallback;
}
