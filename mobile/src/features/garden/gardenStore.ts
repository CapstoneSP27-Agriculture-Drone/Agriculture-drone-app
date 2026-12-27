import { create } from 'zustand';

import {
  addGardenPhotoApi,
  createGardenDraftApi,
  deleteGardenApi,
  deleteGardenPhotoApi,
  fetchMyGarden,
  fetchMyGardens,
  mapGardenApiToRecord,
  submitGardenForReviewApi,
  updateGardenApi,
  type SaveGardenPayload,
} from '../../api/garden';
import { verticesToGeoJson } from './geoUtils';
import type {
  CropGroup,
  GardenPhotoItem,
  GardenRecord,
  LatLngPoint,
} from './types';

export interface UpsertGardenInput {
  id?: string;
  name: string;
  cropGroup: CropGroup;
  cropType: string;
  declaredAreaHa: number;
  difficultTerrain: boolean;
  province: string;
  addressText: string;
  note: string;
  vertices: LatLngPoint[];
  photos: GardenPhotoItem[];
  submitForReview: boolean;
}

interface GardenState {
  gardens: GardenRecord[];
  hydrated: boolean;
  loading: boolean;
  /** Bộ đệm đỉnh đa giác vừa vẽ trực tiếp trên Tab Ruộng để truyền sang màn hình Khai báo ruộng */
  pendingDraftVertices: LatLngPoint[];
  editingBoundaryGardenId: string | null;
  hydrate: (force?: boolean) => Promise<void>;
  setPendingDraftVertices: (vertices: LatLngPoint[], editingGardenId?: string | null) => void;
  clearPendingDraftVertices: () => void;
  upsertGarden: (input: UpsertGardenInput) => Promise<GardenRecord>;
  deleteGarden: (id: string) => Promise<void>;
}

export const useGardenStore = create<GardenState>((set, get) => ({
  gardens: [],
  hydrated: false,
  loading: false,
  pendingDraftVertices: [],
  editingBoundaryGardenId: null,

  hydrate: async (force = false) => {
    if (get().loading) return;
    if (get().hydrated && !force) return;
    set({ loading: true });
    try {
      const prevMap = new Map<string, string>();
      for (const g of get().gardens) {
        for (const p of g.photos) {
          if (p.storageKey && p.uri) {
            prevMap.set(p.storageKey, p.uri);
          }
        }
      }
      const list = await fetchMyGardens();
      const records = list.map((dto) => mapGardenApiToRecord(dto, prevMap));
      set({ gardens: records, hydrated: true, loading: false });
    } catch {
      set({ hydrated: true, loading: false });
    }
  },

  setPendingDraftVertices: (vertices, editingGardenId = null) => {
    set({
      pendingDraftVertices: vertices,
      editingBoundaryGardenId: editingGardenId,
    });
  },

  clearPendingDraftVertices: () => {
    set({
      pendingDraftVertices: [],
      editingBoundaryGardenId: null,
    });
  },

  upsertGarden: async (input) => {
    const polygonGeoJson = verticesToGeoJson(input.vertices);
    const payload: SaveGardenPayload = {
      name: input.name.trim(),
      cropGroup: input.cropGroup,
      cropType: input.cropType.trim(),
      declaredAreaHa: Number(input.declaredAreaHa.toFixed(4)),
      difficultTerrain: input.difficultTerrain,
      province: input.province.trim() || null,
      addressText: input.addressText.trim(),
      note: input.note.trim() || null,
      polygonGeoJson,
    };

    const existingRecord = input.id
      ? get().gardens.find((g) => g.id === input.id)
      : undefined;

    let savedDto = existingRecord
      ? await updateGardenApi(existingRecord.id, payload)
      : await createGardenDraftApi(payload);

    // Xóa các ảnh cũ người dùng đã gỡ bỏ trên giao diện
    if (existingRecord) {
      const keptIds = new Set(input.photos.filter((p) => p.persisted).map((p) => p.id));
      for (const oldPhoto of existingRecord.photos) {
        if (oldPhoto.persisted && !keptIds.has(oldPhoto.id)) {
          await deleteGardenPhotoApi(savedDto.id, oldPhoto.id);
        }
      }
    }

    // Gắn các ảnh thực địa mới chụp (đã upload lên private bucket /uploads/kyc) vào vườn
    const localUriByKey = new Map<string, string>();
    for (const photo of input.photos) {
      if (photo.storageKey && photo.uri) {
        localUriByKey.set(photo.storageKey, photo.uri);
      }
      if (!photo.persisted && photo.storageKey && photo.lat != null && photo.lng != null) {
        await addGardenPhotoApi(savedDto.id, {
          storageKey: photo.storageKey,
          lat: photo.lat,
          lng: photo.lng,
          takenAt: photo.takenAt,
        });
      }
    }

    // Nếu người dùng bấm "Gửi duyệt online" -> gọi endpoint /submit để BE kiểm tra NoFlyZone & >= 2 ảnh trong ranh
    if (input.submitForReview) {
      savedDto = await submitGardenForReviewApi(savedDto.id);
    } else {
      savedDto = await fetchMyGarden(savedDto.id);
    }

    const record = mapGardenApiToRecord(savedDto, localUriByKey);
    const existingList = get().gardens;
    const nextList = existingRecord
      ? existingList.map((g) => (g.id === record.id ? record : g))
      : [record, ...existingList];

    set({
      gardens: nextList,
      pendingDraftVertices: [],
      editingBoundaryGardenId: null,
    });
    return record;
  },

  deleteGarden: async (id) => {
    await deleteGardenApi(id);
    set({ gardens: get().gardens.filter((g) => g.id !== id) });
  },
}));
