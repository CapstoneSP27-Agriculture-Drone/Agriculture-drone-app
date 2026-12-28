import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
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

const BOUNDARY_DRAFT_STORAGE_KEY = 'agridrone.garden.boundaryDraft.v1';
const isServerRender = Platform.OS === 'web' && typeof window === 'undefined';

interface PersistedBoundaryDraft {
  vertices: LatLngPoint[];
  editingBoundaryGardenId: string | null;
}

function cloneVertices(vertices: LatLngPoint[]): LatLngPoint[] {
  return vertices.map((v) => ({ lat: v.lat, lng: v.lng }));
}

async function persistBoundaryDraft(draft: PersistedBoundaryDraft | null): Promise<void> {
  if (isServerRender) return;
  try {
    if (!draft || draft.vertices.length === 0) {
      await AsyncStorage.removeItem(BOUNDARY_DRAFT_STORAGE_KEY);
    } else {
      await AsyncStorage.setItem(BOUNDARY_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    }
  } catch {
    // Non-critical draft cache failure
  }
}

async function loadPersistedBoundaryDraft(): Promise<PersistedBoundaryDraft | null> {
  if (isServerRender) return null;
  try {
    const raw = await AsyncStorage.getItem(BOUNDARY_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedBoundaryDraft>;
    if (!Array.isArray(parsed.vertices) || parsed.vertices.length === 0) return null;
    return {
      vertices: cloneVertices(parsed.vertices),
      editingBoundaryGardenId:
        typeof parsed.editingBoundaryGardenId === 'string'
          ? parsed.editingBoundaryGardenId
          : null,
    };
  } catch {
    return null;
  }
}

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
  /** Bộ đệm đỉnh đa giác lưu tạm dùng chung giữa màn hình Form và Bản đồ */
  pendingDraftVertices: LatLngPoint[];
  editingBoundaryGardenId: string | null;
  /** Tăng mỗi khi người dùng bấm "Vẽ lại ranh" từ màn Form để kích hoạt chế độ sửa trên Map */
  redrawRequestToken: number;
  redrawCameFromForm: boolean;
  /** Tăng mỗi khi người dùng bấm "Áp dụng / Tiếp tục" trên Map để Form đồng bộ ranh mới */
  boundaryDraftRevision: number;
  hydrate: (force?: boolean) => Promise<void>;
  setPendingDraftVertices: (vertices: LatLngPoint[], editingGardenId?: string | null) => void;
  requestBoundaryRedraw: (vertices: LatLngPoint[], editingGardenId?: string | null) => void;
  applyBoundaryDraft: (vertices: LatLngPoint[], editingGardenId?: string | null) => void;
  cancelBoundaryRedraw: () => void;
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
  redrawRequestToken: 0,
  redrawCameFromForm: false,
  boundaryDraftRevision: 0,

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
      const [list, savedDraft] = await Promise.all([
        fetchMyGardens(),
        get().pendingDraftVertices.length === 0
          ? loadPersistedBoundaryDraft()
          : Promise.resolve(null),
      ]);
      const records = list.map((dto) => mapGardenApiToRecord(dto, prevMap));
      set((state) => ({
        gardens: records,
        hydrated: true,
        loading: false,
        pendingDraftVertices:
          state.pendingDraftVertices.length > 0
            ? state.pendingDraftVertices
            : (savedDraft?.vertices ?? []),
        editingBoundaryGardenId:
          state.pendingDraftVertices.length > 0
            ? state.editingBoundaryGardenId
            : (savedDraft?.editingBoundaryGardenId ?? null),
      }));
    } catch {
      set({ hydrated: true, loading: false });
    }
  },

  setPendingDraftVertices: (vertices, editingGardenId = null) => {
    const cloned = cloneVertices(vertices);
    set({
      pendingDraftVertices: cloned,
      editingBoundaryGardenId: editingGardenId,
    });
    void persistBoundaryDraft(
      cloned.length > 0 ? { vertices: cloned, editingBoundaryGardenId: editingGardenId } : null,
    );
  },

  requestBoundaryRedraw: (vertices, editingGardenId = null) => {
    const cloned = cloneVertices(vertices);
    set((state) => ({
      pendingDraftVertices: cloned,
      editingBoundaryGardenId: editingGardenId,
      redrawRequestToken: state.redrawRequestToken + 1,
      redrawCameFromForm: true,
    }));
    void persistBoundaryDraft(
      cloned.length > 0 ? { vertices: cloned, editingBoundaryGardenId: editingGardenId } : null,
    );
  },

  applyBoundaryDraft: (vertices, editingGardenId = null) => {
    const cloned = cloneVertices(vertices);
    set((state) => ({
      pendingDraftVertices: cloned,
      editingBoundaryGardenId: editingGardenId,
      redrawCameFromForm: false,
      boundaryDraftRevision: state.boundaryDraftRevision + 1,
    }));
    void persistBoundaryDraft(
      cloned.length > 0 ? { vertices: cloned, editingBoundaryGardenId: editingGardenId } : null,
    );
  },

  cancelBoundaryRedraw: () => {
    set({ redrawCameFromForm: false });
  },

  clearPendingDraftVertices: () => {
    set({
      pendingDraftVertices: [],
      editingBoundaryGardenId: null,
      redrawCameFromForm: false,
    });
    void persistBoundaryDraft(null);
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
      if (!photo.persisted && photo.storageKey) {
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
      redrawCameFromForm: false,
    });
    void persistBoundaryDraft(null);
    return record;
  },

  deleteGarden: async (id) => {
    await deleteGardenApi(id);
    set((state) => ({
      gardens: state.gardens.filter((g) => g.id !== id),
      pendingDraftVertices:
        state.editingBoundaryGardenId === id ? [] : state.pendingDraftVertices,
      editingBoundaryGardenId:
        state.editingBoundaryGardenId === id ? null : state.editingBoundaryGardenId,
    }));
    if (get().editingBoundaryGardenId === null && get().pendingDraftVertices.length === 0) {
      void persistBoundaryDraft(null);
    }
  },
}));
