import { AREA_TOLERANCE_RATIO, type LatLngPoint } from './types';

const EARTH_RADIUS_M = 6378137;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Tính khoảng cách giữa 2 tọa độ WGS84 (mét) theo Haversine.
 */
export function distanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Tính diện tích đa giác ranh ruộng trên mặt cầu WGS84 (m² và ha).
 */
export function calculatePolygonAreaM2(vertices: LatLngPoint[]): number {
  if (vertices.length < 3) {
    return 0;
  }
  let total = 0;
  for (let i = 0; i < vertices.length; i += 1) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % vertices.length];
    total +=
      toRad(p2.lng - p1.lng) *
      (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

export function calculatePolygonAreaHa(vertices: LatLngPoint[]): number {
  const m2 = calculatePolygonAreaM2(vertices);
  return Number((m2 / 10_000).toFixed(4));
}

export function calculatePolygonPerimeterM(vertices: LatLngPoint[]): number {
  if (vertices.length < 2) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < vertices.length; i += 1) {
    const next = vertices[(i + 1) % vertices.length];
    if (vertices.length === 2 && i === 1) break;
    sum += distanceMeters(vertices[i], next);
  }
  return Math.round(sum);
}

export function calculateCentroid(vertices: LatLngPoint[]): LatLngPoint {
  if (vertices.length === 0) {
    return { lat: 0, lng: 0 };
  }
  const sum = vertices.reduce(
    (acc, v) => ({ lat: acc.lat + v.lat, lng: acc.lng + v.lng }),
    { lat: 0, lng: 0 },
  );
  return {
    lat: Number((sum.lat / vertices.length).toFixed(6)),
    lng: Number((sum.lng / vertices.length).toFixed(6)),
  };
}

/**
 * Kiểm tra tọa độ GPS của ảnh chụp có nằm bên trong đa giác ranh ruộng hay không (Ray-Casting).
 * Cho phép sai số đệm GPS thực tế 15 mét sát mép bờ ruộng để tránh từ chối oan khi nông dân đứng ngay bờ chụp vào ruộng.
 */
export function isPointInsideOrNearPolygon(
  lat: number,
  lng: number,
  vertices: LatLngPoint[],
  gpsToleranceMeters = 15,
): boolean {
  if (vertices.length < 3) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].lng;
    const yi = vertices[i].lat;
    const xj = vertices[j].lng;
    const yj = vertices[j].lat;

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  if (inside) {
    return true;
  }

  // Kiểm tra khoảng cách đến cạnh gần nhất nếu đứng ngay trên bờ ranh (sai số chip GPS điện thoại ~5-15m)
  return gpsToleranceMeters > 0 && distanceToBoundaryMeters(lat, lng, vertices) <= gpsToleranceMeters;
}

/** Khoảng cách từ một điểm tới cạnh ranh gần nhất (mét). */
export function distanceToBoundaryMeters(
  lat: number,
  lng: number,
  vertices: LatLngPoint[],
): number {
  return Math.min(
    ...vertices.map((a, i) =>
      distancePointToSegmentMeters({ lat, lng }, a, vertices[(i + 1) % vertices.length]),
    ),
  );
}

function distancePointToSegmentMeters(
  p: LatLngPoint,
  a: LatLngPoint,
  b: LatLngPoint,
): number {
  const cosLat = Math.max(0.01, Math.cos(toRad(p.lat)));
  const px = p.lng * cosLat;
  const py = p.lat;
  const ax = a.lng * cosLat;
  const ay = a.lat;
  const bx = b.lng * cosLat;
  const by = b.lat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return distanceMeters(p, a);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const closest: LatLngPoint = {
    lat: ay + t * dy,
    lng: (ax + t * dx) / cosLat,
  };
  return distanceMeters(p, closest);
}

export function verticesToGeoJson(vertices: LatLngPoint[]): string {
  if (vertices.length < 3) {
    return '';
  }
  const ring = vertices.map((v) => [
    Number(v.lng.toFixed(6)),
    Number(v.lat.toFixed(6)),
  ]);
  ring.push([ring[0][0], ring[0][1]]);
  return JSON.stringify({
    type: 'Polygon',
    coordinates: [ring],
  });
}

export function geoJsonToVertices(rawGeoJson?: string | null): LatLngPoint[] {
  if (!rawGeoJson || !rawGeoJson.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(rawGeoJson) as {
      type?: string;
      coordinates?: number[][][];
    };
    if (parsed.type !== 'Polygon' || !Array.isArray(parsed.coordinates?.[0])) {
      return [];
    }
    const ring = parsed.coordinates[0];
    const limit = ring.length > 1 ? ring.length - 1 : ring.length;
    const out: LatLngPoint[] = [];
    for (let i = 0; i < limit; i += 1) {
      const pair = ring[i];
      if (
        Array.isArray(pair) &&
        pair.length >= 2 &&
        Number.isFinite(pair[0]) &&
        Number.isFinite(pair[1])
      ) {
        out.push({ lat: Number(pair[1]), lng: Number(pair[0]) });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Tỷ lệ lệch tính trên số đo từ ranh, khớp với backend và web quản lý. */
export function evaluateAreaMismatch(
  declaredAreaHa: number,
  measuredAreaHa: number,
): { ratio: number; flagged: boolean } {
  if (!Number.isFinite(declaredAreaHa) || declaredAreaHa <= 0 || measuredAreaHa <= 0) {
    return { ratio: 0, flagged: false };
  }
  const ratio = Math.abs(measuredAreaHa - declaredAreaHa) / measuredAreaHa;
  return {
    ratio: Number(ratio.toFixed(4)),
    flagged: ratio > AREA_TOLERANCE_RATIO,
  };
}

export function formatAreaForInput(areaHa: number): string {
  if (!Number.isFinite(areaHa) || areaHa <= 0) {
    return '';
  }
  return Number(areaHa.toFixed(4)).toString();
}

export function parseAreaInput(text: string): number {
  return Number(text.replace(',', '.'));
}

/** Khớp giới hạn declaredAreaHa của backend */
export function isValidDeclaredArea(areaHa: number): boolean {
  return Number.isFinite(areaHa) && areaHa >= 0.001 && areaHa <= 5000;
}

export function formatAreaHaDisplay(areaHa: number): string {
  if (!Number.isFinite(areaHa) || areaHa <= 0) {
    return '0 ha';
  }
  if (areaHa < 0.1) {
    return `${Math.round(areaHa * 10_000).toLocaleString('vi-VN')} m² (${areaHa.toFixed(3)} ha)`;
  }
  return `${areaHa.toFixed(2)} ha`;
}
