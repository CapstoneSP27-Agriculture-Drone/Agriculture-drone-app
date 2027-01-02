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
  withdrawGardenApi,
  updateGardenApi,
  type SaveGardenPayload,
} from '../../api/garden';
import { verticesToGeoJson } from './geoUtils';
import type {
  CropGroup,
  GardenAddress,
  GardenPhotoItem,
  GardenRecord,
  LatLngPoint,
  TerrainObstacle,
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

/** Nội dung Form chưa lưu, giữ lại trong lúc khách sang bản đồ vẽ lại ranh */
export interface GardenFormDraft {
  gardenId: string | null;
  name: string;
  cropType: string;
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[];
  obstacleNote: string;
  province: string;
  addressText: string;
  note: string;
  photos: GardenPhotoItem[];
}

export interface UpsertGardenInput {
  id?: string;
  /** Gọi ngay khi vườn mới đã có trên máy chủ, để lần lưu lại sau lỗi không tạo thêm vườn */
  onCreated?: (id: string) => void;
  name: string;
  cropGroup: CropGroup;
  cropType: string;
  declaredAreaHa: number;
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[];
  obstacleNote: string;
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
  /** Diện tích khách đã xác nhận cho ranh đang lưu tạm */
  pendingDeclaredAreaHa: number | null;
  /** Địa chỉ nhập trước khi vẽ vườn mới, để Form điền sẵn */
  newGardenAddress: GardenAddress | null;
  setNewGardenAddress: (address: GardenAddress) => void;
  /** Khác 0 khi Form yêu cầu "Vẽ lại ranh" mà chưa màn Map nào nhận; Map nhận xong thì trả về 0 */
  redrawRequestToken: number;
  consumeRedrawRequest: () => void;
  redrawCameFromForm: boolean;
  redrawFormDraft: GardenFormDraft | null;
  /** Tăng mỗi khi người dùng bấm "Áp dụng / Tiếp tục" trên Map để Form đồng bộ ranh mới */
  boundaryDraftRevision: number;
  hydrate: (force?: boolean) => Promise<void>;
  setPendingDraftVertices: (vertices: LatLngPoint[], editingGardenId?: string | null) => void;
  requestBoundaryRedraw: (
    vertices: LatLngPoint[],
    declaredAreaHa: number | null,
    form: GardenFormDraft,
  ) => void;
  applyBoundaryDraft: (
    vertices: LatLngPoint[],
    editingGardenId: string | null,
    declaredAreaHa: number,
  ) => void;
  cancelBoundaryRedraw: () => void;
  clearPendingDraftVertices: () => void;
  upsertGarden: (input: UpsertGardenInput) => Promise<GardenRecord>;
  withdrawGarden: (id: string) => Promise<void>;
  deleteGarden: (id: string) => Promise<void>;
}

/** Số lần vườn đã đổi trên máy chủ từ app này, để bỏ danh sách tải chậm mang trạng thái cũ */
let gardenWrites = 0;

export const useGardenStore = create<GardenState>((set, get) => ({
  gardens: [],
  hydrated: false,
  loading: false,
  pendingDraftVertices: [],
  editingBoundaryGardenId: null,
  pendingDeclaredAreaHa: null,
  newGardenAddress: null,
  redrawRequestToken: 0,
  redrawCameFromForm: false,
  redrawFormDraft: null,
  boundaryDraftRevision: 0,

  hydrate: async (force = false) => {
    if (get().loading) return;
    if (get().hydrated && !force) return;
    set({ loading: true });
    const writesBefore = gardenWrites;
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
        gardens: writesBefore === gardenWrites ? records : state.gardens,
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

  setNewGardenAddress: (address) => set({ newGardenAddress: address }),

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

  requestBoundaryRedraw: (vertices, declaredAreaHa, form) => {
    const cloned = cloneVertices(vertices);
    const editingGardenId = form.gardenId;
    set((state) => ({
      pendingDeclaredAreaHa: declaredAreaHa,
      pendingDraftVertices: cloned,
      editingBoundaryGardenId: editingGardenId,
      redrawRequestToken: state.redrawRequestToken + 1,
      redrawCameFromForm: true,
      redrawFormDraft: form,
    }));
    void persistBoundaryDraft(
      cloned.length > 0 ? { vertices: cloned, editingBoundaryGardenId: editingGardenId } : null,
    );
  },

  consumeRedrawRequest: () => set({ redrawRequestToken: 0 }),

  applyBoundaryDraft: (vertices, editingGardenId, declaredAreaHa) => {
    const cloned = cloneVertices(vertices);
    set((state) => ({
      pendingDeclaredAreaHa: declaredAreaHa,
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
      pendingDeclaredAreaHa: null,
      newGardenAddress: null,
      redrawCameFromForm: false,
      redrawFormDraft: null,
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
      obstacles: input.difficultTerrain ? input.obstacles : [],
      obstacleNote: (input.difficultTerrain && input.obstacleNote.trim()) || null,
      province: input.province.trim() || null,
      addressText: input.addressText.trim(),
      note: input.note.trim() || null,
      polygonGeoJson,
    };

    const existingRecord = input.id
      ? get().gardens.find((g) => g.id === input.id)
      : undefined;

    // Vườn đã có thì gửi ảnh trước rồi mới cập nhật: cập nhật vườn đã duyệt sẽ chuyển nó sang chờ duyệt
    // và khóa sửa. Máy chủ tự tính lại ảnh trong/ngoài ranh khi ranh đổi.
    let savedDto = existingRecord
      ? await fetchMyGarden(existingRecord.id)
      : await createGardenDraftApi(payload);

    if (!existingRecord) {
      const created = mapGardenApiToRecord(savedDto);
      set((state) => ({ gardens: [created, ...state.gardens] }));
      input.onCreated?.(created.id);
    }

    // So với ảnh đang có trên máy chủ, vì lần lưu trước có thể đã gửi hoặc xóa được một phần rồi mới lỗi
    const serverPhotos = savedDto.photos ?? [];

    // Xóa các ảnh cũ người dùng đã gỡ bỏ trên giao diện
    if (existingRecord) {
      const knownIds = new Set(existingRecord.photos.map((p) => p.id));
      const keptKeys = new Set(input.photos.map((p) => p.storageKey));
      for (const photo of serverPhotos) {
        if (knownIds.has(photo.id) && !keptKeys.has(photo.storageKey)) {
          await deleteGardenPhotoApi(savedDto.id, photo.id);
        }
      }
    }

    // Gắn các ảnh thực địa mới chụp (đã upload lên private bucket /uploads/kyc) vào vườn
    const sentKeys = new Set(serverPhotos.map((p) => p.storageKey));
    const localUriByKey = new Map<string, string>();
    for (const photo of input.photos) {
      if (photo.storageKey && photo.uri) {
        localUriByKey.set(photo.storageKey, photo.uri);
      }
      if (!photo.persisted && photo.storageKey && !sentKeys.has(photo.storageKey)) {
        const saved = await addGardenPhotoApi(savedDto.id, {
          storageKey: photo.storageKey,
          lat: photo.lat,
          lng: photo.lng,
          takenAt: photo.takenAt,
        });
        const gardenId = savedDto.id;
        const sentPhoto: GardenPhotoItem = { ...photo, id: saved.id, persisted: true };
        set((state) => ({
          gardens: state.gardens.map((g) =>
            g.id === gardenId ? { ...g, photos: [...g.photos, sentPhoto] } : g,
          ),
        }));
      }
    }

    if (existingRecord) {
      savedDto = await updateGardenApi(existingRecord.id, payload);
    }

    // Nếu người dùng bấm "Gửi duyệt online" -> gọi endpoint /submit để BE kiểm tra NoFlyZone & >= 2 ảnh trong ranh
    if (input.submitForReview) {
      savedDto = await submitGardenForReviewApi(savedDto.id);
    } else {
      savedDto = await fetchMyGarden(savedDto.id);
    }

    const record = mapGardenApiToRecord(savedDto, localUriByKey);

    gardenWrites += 1;
    set({
      gardens: get().gardens.map((g) => (g.id === record.id ? record : g)),
      pendingDraftVertices: [],
      editingBoundaryGardenId: null,
      pendingDeclaredAreaHa: null,
      newGardenAddress: null,
      redrawCameFromForm: false,
      redrawFormDraft: null,
    });
    void persistBoundaryDraft(null);
    return record;
  },

  withdrawGarden: async (id) => {
    const dto = await withdrawGardenApi(id);
    gardenWrites += 1;
    set((state) => ({
      gardens: state.gardens.map((g) =>
        g.id === id ? { ...mapGardenApiToRecord(dto), photos: g.photos } : g,
      ),
    }));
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
