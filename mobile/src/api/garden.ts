import axios from 'axios';

import { apiClient } from './client';
import { geoJsonToVertices } from '../features/garden/geoUtils';
import type {
  CropGroup,
  GardenPhotoItem,
  GardenRecord,
  GardenStatus,
  TerrainObstacle,
} from '../features/garden/types';

export interface SaveGardenPayload {
  name: string;
  cropGroup: CropGroup;
  cropType: string;
  declaredAreaHa: number;
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[];
  obstacleNote: string | null;
  province?: string | null;
  addressText: string;
  note?: string | null;
  polygonGeoJson: string;
}

export interface CheckBoundaryPayload {
  /** Chỉ gửi khi vẽ lại ranh của vườn đã có */
  gardenId?: string | null;
  declaredAreaHa: number;
  polygonGeoJson: string;
}

export interface BoundaryCheckApiResponse {
  measuredAreaHa: number;
  perimeterM: number;
  areaMismatchRatio: number;
  areaMismatchFlagged: boolean;
  /** Khác rỗng nghĩa là phải vẽ lại ranh */
  issues: { code: string; message: string }[];
}

export interface AddGardenPhotoPayload {
  storageKey: string;
  lat?: number | null;
  lng?: number | null;
  takenAt?: string;
}

export interface GardenPhotoApiResponse {
  id: string;
  storageKey: string;
  lat: number;
  lng: number;
  takenAt: string;
  insidePolygon: boolean;
  createdAt: string;
}

export interface GardenApiResponse {
  id: string;
  ownerId: string;
  ownerName: string | null;
  ownerPhone: string | null;
  code: string;
  name: string;
  cropGroup: CropGroup;
  cropType: string | null;
  declaredAreaHa: number | null;
  measuredAreaHa: number | null;
  perimeterM: number;
  areaMismatchRatio: number | null;
  areaMismatchFlagged: boolean;
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[] | null;
  obstacleNote: string | null;
  province: string | null;
  addressText: string | null;
  note: string | null;
  polygonGeoJson: string;
  centroidLat: number | null;
  centroidLng: number | null;
  status: GardenStatus;
  rejectionReason: string | null;
  terrainNotice?: string | null;
  lockedByOrder?: boolean;
  reviewedAt: string | null;
  validPhotoCount: number;
  photos: GardenPhotoApiResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface NoFlyZoneApiResponse {
  id: string;
  name: string;
  description: string | null;
  geometryGeoJson: string;
  validFrom: string | null;
  validTo: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export function mapGardenApiToRecord(
  dto: GardenApiResponse,
  localUriByKey?: Map<string, string>,
): GardenRecord {
  const vertices = geoJsonToVertices(dto.polygonGeoJson);
  const photos: GardenPhotoItem[] = (dto.photos ?? []).map((p) => ({
    id: p.id,
    storageKey: p.storageKey,
    uri: localUriByKey?.get(p.storageKey) ?? '',
    lat: p.lat,
    lng: p.lng,
    takenAt: p.takenAt,
    insidePolygon: p.insidePolygon,
    persisted: true,
  }));

  return {
    id: dto.id,
    name: dto.name,
    cropGroup: dto.cropGroup,
    cropType: dto.cropType ?? '',
    declaredAreaHa: Number(dto.declaredAreaHa ?? 0),
    measuredAreaHa: Number(dto.measuredAreaHa ?? 0),
    perimeterM: dto.perimeterM ?? 0,
    areaMismatchRatio: Number(dto.areaMismatchRatio ?? 0),
    areaMismatchFlagged: Boolean(dto.areaMismatchFlagged),
    difficultTerrain: Boolean(dto.difficultTerrain),
    obstacles: dto.obstacles ?? [],
    obstacleNote: dto.obstacleNote ?? '',
    province: dto.province ?? '',
    addressText: dto.addressText ?? '',
    note: dto.note ?? '',
    polygonGeoJson: dto.polygonGeoJson,
    vertices,
    centroidLat: dto.centroidLat ?? (vertices[0]?.lat ?? 0),
    centroidLng: dto.centroidLng ?? (vertices[0]?.lng ?? 0),
    photos,
    status: dto.status,
    rejectionReason: dto.rejectionReason ?? null,
    terrainNotice: dto.terrainNotice ?? null,
    lockedByOrder: Boolean(dto.lockedByOrder),
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

export async function fetchMyGardens(status?: GardenStatus): Promise<GardenApiResponse[]> {
  const res = await apiClient.get<GardenApiResponse[]>('/gardens', {
    params: status ? { status } : undefined,
  });
  return res.data;
}

export async function fetchMyGarden(gardenId: string): Promise<GardenApiResponse> {
  const res = await apiClient.get<GardenApiResponse>(`/gardens/${gardenId}`);
  return res.data;
}

export async function checkGardenBoundaryApi(
  payload: CheckBoundaryPayload,
): Promise<BoundaryCheckApiResponse> {
  const res = await apiClient.post<BoundaryCheckApiResponse>('/gardens/boundary-check', payload);
  return res.data;
}

/** Mức phụ phí địa hình khó, 0.1 nghĩa là thêm 10% phí bay */
export async function fetchTerrainSurchargeRate(): Promise<number> {
  const res = await apiClient.get<{ rate: number }>('/gardens/terrain-surcharge');
  return Number(res.data.rate);
}

export async function createGardenDraftApi(payload: SaveGardenPayload): Promise<GardenApiResponse> {
  const res = await apiClient.post<GardenApiResponse>('/gardens', payload);
  return res.data;
}

export async function updateGardenApi(
  gardenId: string,
  payload: SaveGardenPayload,
): Promise<GardenApiResponse> {
  const res = await apiClient.patch<GardenApiResponse>(`/gardens/${gardenId}`, payload);
  return res.data;
}

export async function deleteGardenApi(gardenId: string): Promise<void> {
  await apiClient.delete(`/gardens/${gardenId}`);
}

export async function addGardenPhotoApi(
  gardenId: string,
  payload: AddGardenPhotoPayload,
): Promise<GardenPhotoApiResponse> {
  const res = await apiClient.post<GardenPhotoApiResponse>(
    `/gardens/${gardenId}/photos`,
    payload,
  );
  return res.data;
}

export async function deleteGardenPhotoApi(gardenId: string, photoId: string): Promise<void> {
  await apiClient.delete(`/gardens/${gardenId}/photos/${photoId}`);
}

export async function submitGardenForReviewApi(gardenId: string): Promise<GardenApiResponse> {
  const res = await apiClient.post<GardenApiResponse>(`/gardens/${gardenId}/submit`);
  return res.data;
}

/** Rút vườn đang chờ duyệt về "Nháp" để sửa (BPMN 7.2) */
export async function withdrawGardenApi(gardenId: string): Promise<GardenApiResponse> {
  const res = await apiClient.post<GardenApiResponse>(`/gardens/${gardenId}/withdraw`);
  return res.data;
}

/**
 * Các mục chưa đạt khi gửi duyệt (BPMN 6.2) hoặc khi sửa vườn đã duyệt (BPMN 13.3), dạng mã -> nội dung.
 * Trả null nếu là lỗi khác.
 */
export function extractReviewIssues(error: unknown): Record<string, string> | null {
  if (
    !axios.isAxiosError<{ fieldErrors?: Record<string, string> }>(error) ||
    !(error.config?.url?.endsWith('/submit') || error.config?.method === 'patch')
  ) {
    return null;
  }
  const issues = error.response?.data?.fieldErrors;
  const codes = Object.keys(issues ?? {});
  // Lỗi nhập liệu thường cũng nằm ở fieldErrors nhưng khóa là tên ô (vd "addressText"), không phải mã
  return issues && codes.length > 0 && codes.every((code) => /^[A-Z_]+$/.test(code))
    ? issues
    : null;
}

export async function fetchActiveNoFlyZones(): Promise<NoFlyZoneApiResponse[]> {
  const res = await apiClient.get<NoFlyZoneApiResponse[]>('/no-fly-zones');
  return res.data;
}
