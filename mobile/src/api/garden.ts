import { apiClient } from './client';
import { geoJsonToVertices } from '../features/garden/geoUtils';
import type {
  CropGroup,
  GardenPhotoItem,
  GardenRecord,
  GardenStatus,
} from '../features/garden/types';

export interface SaveGardenPayload {
  name: string;
  cropGroup: CropGroup;
  cropType: string;
  declaredAreaHa: number;
  difficultTerrain: boolean;
  province?: string | null;
  addressText: string;
  note?: string | null;
  polygonGeoJson: string;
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
  province: string | null;
  addressText: string | null;
  note: string | null;
  polygonGeoJson: string;
  centroidLat: number | null;
  centroidLng: number | null;
  status: GardenStatus;
  rejectionReason: string | null;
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

export async function fetchActiveNoFlyZones(): Promise<NoFlyZoneApiResponse[]> {
  const res = await apiClient.get<NoFlyZoneApiResponse[]>('/no-fly-zones');
  return res.data;
}
