import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';

import {
  calculateCentroid,
  calculatePolygonAreaHa,
  calculatePolygonPerimeterM,
  evaluateAreaMismatch,
  verticesToGeoJson,
} from './geoUtils';
import type {
  CropGroup,
  GardenPhotoItem,
  GardenRecord,
  GardenStatus,
  LatLngPoint,
} from './types';

const STORAGE_KEY = 'agridrone.gardens.v1';
const isServerRender = Platform.OS === 'web' && typeof window === 'undefined';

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
  /** Bộ đệm đỉnh đa giác vừa vẽ trực tiếp trên Tab Ruộng để truyền sang màn hình Khai báo ruộng */
  pendingDraftVertices: LatLngPoint[];
  editingBoundaryGardenId: string | null;
  hydrate: () => Promise<void>;
  setPendingDraftVertices: (vertices: LatLngPoint[], editingGardenId?: string | null) => void;
  clearPendingDraftVertices: () => void;
  upsertGarden: (input: UpsertGardenInput) => Promise<GardenRecord>;
  deleteGarden: (id: string) => Promise<void>;
}

async function persistGardens(items: GardenRecord[]): Promise<void> {
  if (isServerRender) return;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage write failures
  }
}

export const useGardenStore = create<GardenState>((set, get) => ({
  gardens: [],
  hydrated: false,
  pendingDraftVertices: [],
  editingBoundaryGardenId: null,

  hydrate: async () => {
    if (get().hydrated || isServerRender) {
      return;
    }
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GardenRecord[];
        if (Array.isArray(parsed)) {
          set({ gardens: parsed, hydrated: true });
          return;
        }
      }
    } catch {
      // ignore corrupted local cache
    }
    set({ hydrated: true });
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
    const now = new Date().toISOString();
    const existingList = get().gardens;
    const prev = input.id ? existingList.find((g) => g.id === input.id) : undefined;

    const measuredAreaHa = calculatePolygonAreaHa(input.vertices);
    const perimeterM = calculatePolygonPerimeterM(input.vertices);
    const centroid = calculateCentroid(input.vertices);
    const polygonGeoJson = verticesToGeoJson(input.vertices);
    const mismatch = evaluateAreaMismatch(input.declaredAreaHa, measuredAreaHa);

    // Quy tắc E4 Luồng 2: Nếu khách sửa ranh của vườn đã APPROVED -> quay về PENDING_REVIEW khi gửi, hoặc DRAFT khi lưu nháp
    let nextStatus: GardenStatus = input.submitForReview ? 'PENDING_REVIEW' : 'DRAFT';
    if (!input.submitForReview && prev?.status === 'APPROVED') {
      const boundaryChanged = prev.polygonGeoJson !== polygonGeoJson;
      nextStatus = boundaryChanged ? 'PENDING_REVIEW' : 'APPROVED';
    }

    const record: GardenRecord = {
      id: prev?.id ?? `garden-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: input.name.trim(),
      cropGroup: input.cropGroup,
      cropType: input.cropType.trim(),
      declaredAreaHa: Number(input.declaredAreaHa.toFixed(4)),
      measuredAreaHa,
      perimeterM,
      areaMismatchRatio: mismatch.ratio,
      areaMismatchFlagged: mismatch.flagged,
      difficultTerrain: input.difficultTerrain,
      province: input.province.trim(),
      addressText: input.addressText.trim(),
      note: input.note.trim(),
      polygonGeoJson,
      vertices: input.vertices,
      centroidLat: centroid.lat,
      centroidLng: centroid.lng,
      photos: input.photos,
      status: nextStatus,
      rejectionReason: nextStatus === 'PENDING_REVIEW' ? null : (prev?.rejectionReason ?? null),
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    };

    const nextList = prev
      ? existingList.map((g) => (g.id === record.id ? record : g))
      : [record, ...existingList];

    set({
      gardens: nextList,
      pendingDraftVertices: [],
      editingBoundaryGardenId: null,
    });
    await persistGardens(nextList);
    return record;
  },

  deleteGarden: async (id) => {
    const nextList = get().gardens.filter((g) => g.id !== id);
    set({ gardens: nextList });
    await persistGardens(nextList);
  },
}));
