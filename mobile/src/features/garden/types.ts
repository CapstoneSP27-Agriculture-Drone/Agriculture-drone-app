export type GardenStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export type CropGroup =
  | 'RICE'
  | 'FRUIT_TREE'
  | 'INDUSTRIAL_CROP'
  | 'VEGETABLE'
  | 'OTHER';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

/** Vật cản khiến ruộng khó bay, khớp enum TerrainObstacle của backend */
export type TerrainObstacle = 'POWER_LINE' | 'TREE' | 'WATER' | 'BUILDING';

/** Địa chỉ khách nhập trước khi vẽ ranh vườn mới */
export interface GardenAddress {
  province: string;
  commune: string;
  hamlet: string;
}

export interface GardenPhotoItem {
  id: string;
  storageKey?: string;
  uri: string;
  lat: number | null;
  lng: number | null;
  takenAt: string;
  insidePolygon: boolean;
  persisted?: boolean;
}

export interface GardenRecord {
  id: string;
  name: string;
  cropGroup: CropGroup;
  cropType: string;
  declaredAreaHa: number;
  measuredAreaHa: number;
  perimeterM: number;
  areaMismatchRatio: number;
  areaMismatchFlagged: boolean;
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[];
  /** Vật cản khách tự ghi, ngoài các loại có sẵn */
  obstacleNote: string;
  province: string;
  addressText: string;
  note: string;
  polygonGeoJson: string;
  vertices: LatLngPoint[];
  centroidLat: number;
  centroidLng: number;
  photos: GardenPhotoItem[];
  status: GardenStatus;
  rejectionReason: string | null;
  /** Lời báo khi quản lý sửa địa hình lúc duyệt vườn */
  terrainNotice: string | null;
  /** Vườn đã duyệt đang có đơn chưa kết thúc: chỉ sửa được tên và ghi chú (BPMN 13.1) */
  lockedByOrder: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CROP_GROUP_LABELS: Record<CropGroup, string> = {
  RICE: 'Lúa nước',
  FRUIT_TREE: 'Cây ăn trái',
  INDUSTRIAL_CROP: 'Cây công nghiệp',
  VEGETABLE: 'Rau màu & hoa màu',
  OTHER: 'Cây trồng khác',
};

/** Ba loại cây nhận bay. cropGroup quyết định đơn giá, cropType quyết định chọn drone. */
export const CROP_OPTIONS: { cropGroup: CropGroup; cropType: string }[] = [
  { cropGroup: 'RICE', cropType: 'Lúa' },
  { cropGroup: 'FRUIT_TREE', cropType: 'Sầu riêng' },
  { cropGroup: 'FRUIT_TREE', cropType: 'Xoài' },
];

export const TERRAIN_OBSTACLE_OPTIONS: { key: TerrainObstacle; label: string }[] = [
  { key: 'POWER_LINE', label: 'Dây điện' },
  { key: 'TREE', label: 'Cây cao' },
  { key: 'WATER', label: 'Kênh mương' },
  { key: 'BUILDING', label: 'Sát nhà dân' },
];

export const GARDEN_STATUS_META: Record<
  GardenStatus,
  { label: string; color: string; bgColor: string; mapColor: string }
> = {
  DRAFT: {
    label: 'Bản nháp',
    color: '#0369A1',
    bgColor: '#E0F2FE',
    mapColor: '#38BDF8',
  },
  PENDING_REVIEW: {
    label: 'Chờ duyệt',
    color: '#B45309',
    bgColor: '#FEF3C7',
    mapColor: '#F59E0B',
  },
  APPROVED: {
    label: 'Đã duyệt online',
    color: '#0F766E',
    bgColor: '#CCFBF1',
    mapColor: '#2DD4BF',
  },
  REJECTED: {
    label: 'Bị từ chối',
    color: '#B91C1C',
    bgColor: '#FEE2E2',
    mapColor: '#EF4444',
  },
};

/** Ngưỡng cảnh báo lệch diện tích 20% theo FLOWS_SPEC §4 (AREA_TOLERANCE = 0.20) */
export const AREA_TOLERANCE_RATIO = 0.2;

/** Số ảnh tối thiểu chụp bằng camera có GPS nằm trong ranh (MIN_GARDEN_PHOTOS = 2) */
export const MIN_GARDEN_PHOTOS = 2;
