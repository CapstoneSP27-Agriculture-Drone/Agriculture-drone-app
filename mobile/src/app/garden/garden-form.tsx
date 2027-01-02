import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { extractReviewIssues, fetchTerrainSurchargeRate } from '../../api/garden';
import { extractApiErrorMessage } from '../../api/partner';
import { ImagePreviewModal } from '../../components/ImagePreviewModal';
import { AgriColors } from '../../constants/theme';
import { useGardenStore } from '../../features/garden/gardenStore';
import { captureFieldPhoto } from '../../features/garden/fieldPhoto';
import {
  calculateCentroid,
  calculatePolygonAreaHa,
  calculatePolygonPerimeterM,
  distanceToBoundaryMeters,
  evaluateAreaMismatch,
  formatAreaForInput,
  formatAreaHaDisplay,
  isPointInsideOrNearPolygon,
  isValidDeclaredArea,
  parseAreaInput,
  verticesToGeoJson,
} from '../../features/garden/geoUtils';
import {
  CROP_OPTIONS,
  GARDEN_STATUS_META,
  MIN_GARDEN_PHOTOS,
  TERRAIN_OBSTACLE_OPTIONS,
  type GardenPhotoItem,
  type LatLngPoint,
  type TerrainObstacle,
} from '../../features/garden/types';
import { resolveKycPreviewUri, saveKycPreviewUri } from '../../features/partner/kycPreviewCache';
import { confirm, toast } from '../../ui/feedback';
import { UI } from '../../ui/tokens';

function formatDistance(meters: number): string {
  return meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

function ChoiceChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[styles.cropGroupChip, selected && styles.cropGroupChipSelected]}
    >
      <Text style={[styles.cropGroupChipText, selected && styles.cropGroupChipTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

function terrainSnapshot(t: {
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[];
  obstacleNote: string;
}): string {
  return JSON.stringify(
    t.difficultTerrain ? [[...t.obstacles].sort(), t.obstacleNote.trim()] : null,
  );
}

/** Gom nội dung Form về một chuỗi để biết có gì khác với bản đã lưu */
function formSnapshot(f: {
  name: string;
  cropType: string;
  declaredAreaHa: number;
  difficultTerrain: boolean;
  obstacles: TerrainObstacle[];
  obstacleNote: string;
  addressText: string;
  note: string;
  vertices: LatLngPoint[];
  photos: GardenPhotoItem[];
}): string {
  return JSON.stringify([
    f.name.trim(),
    f.cropType.trim(),
    Number.isFinite(f.declaredAreaHa) ? f.declaredAreaHa.toFixed(4) : '',
    terrainSnapshot(f),
    f.addressText.trim(),
    f.note.trim(),
    verticesToGeoJson(f.vertices),
    f.photos.map((p) => p.storageKey).sort(),
  ]);
}

export default function GardenFormScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; fromMap?: string }>();
  const openedId = typeof params.id === 'string' && params.id.length > 0 ? params.id : undefined;
  /** Vườn mới đã tạo trên máy chủ nhưng bước lưu sau đó bị lỗi (vd mất mạng khi gửi ảnh) */
  const [createdId, setCreatedId] = useState<string>();
  const gardenId = openedId ?? createdId;
  /** Như gardenId nhưng đọc được ngay trong lúc đang lưu, để bước tiếp theo không tạo thêm một vườn trùng */
  const gardenIdRef = useRef(gardenId);
  const handleCreated = (id: string) => {
    gardenIdRef.current = id;
    setCreatedId(id);
  };

  const gardens = useGardenStore((s) => s.gardens);
  const pendingDraftVertices = useGardenStore((s) => s.pendingDraftVertices);
  const editingBoundaryGardenId = useGardenStore((s) => s.editingBoundaryGardenId);
  const pendingDeclaredAreaHa = useGardenStore((s) => s.pendingDeclaredAreaHa);
  const newGardenAddress = useGardenStore((s) => s.newGardenAddress);
  const boundaryDraftRevision = useGardenStore((s) => s.boundaryDraftRevision);
  const requestBoundaryRedraw = useGardenStore((s) => s.requestBoundaryRedraw);
  const clearPendingDraftVertices = useGardenStore((s) => s.clearPendingDraftVertices);
  const upsertGarden = useGardenStore((s) => s.upsertGarden);
  const deleteGarden = useGardenStore((s) => s.deleteGarden);
  const withdrawGarden = useGardenStore((s) => s.withdrawGarden);
  const hydrate = useGardenStore((s) => s.hydrate);

  const existing = useMemo(
    () => (gardenId ? gardens.find((g) => g.id === gardenId) : undefined),
    [gardenId, gardens],
  );

  const initialVertices = useMemo(() => {
    const matchesTarget = existing
      ? editingBoundaryGardenId === existing.id
      : editingBoundaryGardenId === null;
    if (matchesTarget && pendingDraftVertices.length >= 3) {
      return pendingDraftVertices;
    }
    return existing?.vertices ?? [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Diện tích khách đã xác nhận trên bản đồ (BPMN 3.2), chỉ dùng cho đúng vườn đang vẽ
  const confirmedAreaHa =
    initialVertices === pendingDraftVertices ? pendingDeclaredAreaHa : null;

  // Vừa vẽ lại ranh xong: điền lại những gì khách đã nhập và chụp mà chưa lưu
  const [restored] = useState(() => {
    const draft = useGardenStore.getState().redrawFormDraft;
    return draft && draft.gardenId === (gardenId ?? null) ? draft : null;
  });
  const initial = restored ?? existing;

  const [name, setName] = useState(initial?.name ?? '');
  const [cropType, setCropType] = useState(initial?.cropType ?? '');
  const [isOtherCrop, setIsOtherCrop] = useState(
    () => Boolean(initial?.cropType) && !CROP_OPTIONS.some((o) => o.cropType === initial?.cropType),
  );
  const [declaredAreaStr, setDeclaredAreaStr] = useState(() => {
    if (confirmedAreaHa !== null) {
      return formatAreaForInput(confirmedAreaHa);
    }
    if (existing) {
      return String(existing.declaredAreaHa);
    }
    return formatAreaForInput(calculatePolygonAreaHa(initialVertices));
  });
  const hasManualAreaEditRef = useRef(Boolean(existing) || confirmedAreaHa !== null);
  const lastAppliedRevisionRef = useRef(boundaryDraftRevision);
  const [difficultTerrain, setDifficultTerrain] = useState(initial?.difficultTerrain ?? false);
  const [obstacles, setObstacles] = useState<TerrainObstacle[]>(initial?.obstacles ?? []);
  const [obstacleNote, setObstacleNote] = useState(initial?.obstacleNote ?? '');
  const surchargeQuery = useQuery({
    queryKey: ['terrain-surcharge'],
    queryFn: fetchTerrainSurchargeRate,
    enabled: difficultTerrain,
  });
  const [province, setProvince] = useState(
    initial ? initial.province : (newGardenAddress?.province ?? ''),
  );
  const [addressText, setAddressText] = useState(() => {
    if (initial) return initial.addressText;
    return newGardenAddress ? `${newGardenAddress.hamlet}, ${newGardenAddress.commune}` : '';
  });
  const [note, setNote] = useState(initial?.note ?? '');
  const [vertices, setVertices] = useState<LatLngPoint[]>(initialVertices);
  const [photos, setPhotos] = useState<GardenPhotoItem[]>(initial?.photos ?? []);

  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'draft' | 'submit' | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Chỉ cập nhật đa giác & diện tích tự động khi người dùng bấm "Áp dụng" ranh mới từ bản đồ
  useEffect(() => {
    if (boundaryDraftRevision === lastAppliedRevisionRef.current) {
      return;
    }
    const matchesTarget = existing
      ? editingBoundaryGardenId === existing.id
      : editingBoundaryGardenId === null;
    if (!matchesTarget || pendingDraftVertices.length < 3) {
      return;
    }
    lastAppliedRevisionRef.current = boundaryDraftRevision;

    const prevGeoJson = verticesToGeoJson(vertices);
    const nextGeoJson = verticesToGeoJson(pendingDraftVertices);
    if (nextGeoJson !== prevGeoJson) {
      setVertices(pendingDraftVertices);
      hasManualAreaEditRef.current = pendingDeclaredAreaHa !== null;
    }
    if (pendingDeclaredAreaHa !== null) {
      setDeclaredAreaStr(formatAreaForInput(pendingDeclaredAreaHa));
    }
  }, [
    boundaryDraftRevision,
    editingBoundaryGardenId,
    existing,
    pendingDeclaredAreaHa,
    pendingDraftVertices,
    vertices,
  ]);

  const measuredAreaHa = useMemo(() => calculatePolygonAreaHa(vertices), [vertices]);
  const perimeterM = useMemo(() => calculatePolygonPerimeterM(vertices), [vertices]);
  const centroid = useMemo(() => calculateCentroid(vertices), [vertices]);

  // Tự động điền diện tích đo từ đa giác trên bản đồ nếu người dùng chưa sửa tay
  useEffect(() => {
    if (measuredAreaHa <= 0) return;
    if (!hasManualAreaEditRef.current) {
      setDeclaredAreaStr(formatAreaForInput(measuredAreaHa));
      setFieldErrors((prev) => {
        if (!prev.declaredArea) return prev;
        const { declaredArea: _removed, ...rest } = prev;
        return rest;
      });
    }
  }, [measuredAreaHa]);

  const handleChangeDeclaredArea = (text: string) => {
    const sanitized = text.replace(/[^0-9.,]/g, '');
    hasManualAreaEditRef.current = true;
    setDeclaredAreaStr(sanitized);
    if (fieldErrors.declaredArea) {
      setFieldErrors((prev) => {
        const { declaredArea: _removed, ...rest } = prev;
        return rest;
      });
    }
  };

  const handleSyncAreaFromMap = () => {
    if (measuredAreaHa <= 0) {
      toast.info('Chưa có số đo từ bản đồ', 'Vẽ tối thiểu 3 góc ranh ruộng trước.');
      return;
    }
    hasManualAreaEditRef.current = false;
    setDeclaredAreaStr(formatAreaForInput(measuredAreaHa));
    setFieldErrors((prev) => {
      if (!prev.declaredArea) return prev;
      const { declaredArea: _removed, ...rest } = prev;
      return rest;
    });
    toast.success('Đã đồng bộ diện tích từ bản đồ', `${measuredAreaHa.toFixed(3)} ha`);
  };

  const declaredNum = parseAreaInput(declaredAreaStr);
  const mismatch = useMemo(
    () => evaluateAreaMismatch(declaredNum, measuredAreaHa),
    [declaredNum, measuredAreaHa],
  );

  // Tự động tra cứu ngược Tỉnh/Thành & Địa chỉ từ tâm đa giác ruộng nếu ô địa chỉ còn trống
  useEffect(() => {
    if (vertices.length < 3 || (province.trim() && addressText.trim())) {
      return;
    }
    let active = true;
    void (async () => {
      try {
        let resolvedProvince = '';
        let resolvedAddress = '';

        if (Platform.OS !== 'web') {
          const list = await Location.reverseGeocodeAsync({
            latitude: centroid.lat,
            longitude: centroid.lng,
          });
          const first = list[0];
          if (first) {
            resolvedProvince = (first.region || first.city || '').trim();
            const parts = [first.street, first.district || first.subregion, first.city]
              .map((p) => (p ? p.trim() : ''))
              .filter(Boolean);
            resolvedAddress = Array.from(new Set(parts)).join(', ');
          }
        }

        if (!resolvedProvince || !resolvedAddress) {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${centroid.lat}&lon=${centroid.lng}&accept-language=vi`,
          );
          if (res.ok) {
            const data = (await res.json()) as {
              address?: Record<string, string | undefined>;
            };
            const addr = data.address ?? {};
            resolvedProvince =
              resolvedProvince ||
              (addr.city || addr.state || addr.province || addr.county || '').trim();
            const parts = [
              addr.road,
              addr.suburb || addr.village || addr.town,
              addr.city_district || addr.district || addr.county,
            ]
              .map((p) => (p ? p.trim() : ''))
              .filter(Boolean);
            resolvedAddress = resolvedAddress || Array.from(new Set(parts)).join(', ');
          }
        }

        if (!active) return;
        if (resolvedProvince) {
          setProvince((prev) => (prev.trim() ? prev : resolvedProvince));
        }
        if (resolvedAddress) {
          setAddressText((prev) => (prev.trim() ? prev : resolvedAddress));
        }
      } catch {
        // Bỏ qua nếu không có mạng tra cứu địa danh
      }
    })();

    return () => {
      active = false;
    };
  }, [centroid.lat, centroid.lng, vertices.length, province, addressText]);

  // Tính lại theo ranh đang hiển thị, vì khách có thể vẽ lại ranh sau khi đã chụp ảnh
  const checkedPhotos = useMemo(
    () =>
      photos.map((p) => ({
        ...p,
        insidePolygon:
          p.lat !== null &&
          p.lng !== null &&
          isPointInsideOrNearPolygon(p.lat, p.lng, vertices),
      })),
    [photos, vertices],
  );
  const insidePhotosCount = checkedPhotos.filter((p) => p.insidePolygon).length;

  const openRedrawMap = () => {
    requestBoundaryRedraw(
      vertices,
      isValidDeclaredArea(declaredNum) ? declaredNum : null,
      {
        gardenId: gardenIdRef.current ?? null,
        name,
        cropType,
        difficultTerrain,
        obstacles,
        obstacleNote,
        province,
        addressText,
        note,
        photos,
      },
    );
    router.navigate('/(tabs)/map' as never);
  };

  const handleRedrawOnMap = async () => {
    if (capturingPhoto) {
      toast.info('Đang lưu ảnh', 'Chờ ảnh tải lên xong rồi vẽ lại ranh.');
      return;
    }
    if (existing?.status !== 'APPROVED') {
      openRedrawMap();
      return;
    }

    const ok = await confirm({
      variant: 'warning',
      title: 'Vẽ lại ranh giới ruộng?',
      message: 'Vẽ lại ranh giới ruộng sẽ chuyển bản duyệt sang trạng thái chờ duyệt.',
      cancelText: 'Hủy',
      confirmText: 'Đồng ý',
    });
    if (ok) {
      openRedrawMap();
    }
  };

  /** BPMN 7.1: đang chờ duyệt thì chỉ xem, muốn sửa phải rút về nháp */
  const underReview = existing?.status === 'PENDING_REVIEW';
  const approved = existing?.status === 'APPROVED';
  /** BPMN 13.1: đang có đơn thì chỉ sửa được tên và ghi chú */
  const lockedByOrder = approved && existing.lockedByOrder;
  const detailsLocked = underReview || lockedByOrder;
  const terrainChanged =
    !existing ||
    terrainSnapshot(existing) !== terrainSnapshot({ difficultTerrain, obstacles, obstacleNote });
  /** BPMN 13.3: các mục khách đổi làm vườn đã duyệt phải duyệt lại */
  const reviewTriggers =
    approved && !lockedByOrder
      ? [
          verticesToGeoJson(vertices) !== verticesToGeoJson(existing.vertices) ? 'ranh' : '',
          cropType.trim() !== existing.cropType.trim() ? 'loại cây' : '',
          terrainChanged ? 'địa hình' : '',
        ].filter(Boolean)
      : [];
  const saveLabel = approved ? 'Lưu thay đổi' : 'Lưu nháp';

  // Tỉnh không tính vào đây: app tự điền khi ô trống nên khách chưa sửa gì cũng có thể khác bản đã lưu
  const hasUnsavedChanges =
    !underReview &&
    (capturingPhoto ||
      (existing
        ? formSnapshot(existing) !==
          formSnapshot({
            name,
            cropType,
            declaredAreaHa: declaredNum,
            difficultTerrain,
            obstacles,
            obstacleNote,
            addressText,
            note,
            vertices,
            photos,
          })
        : vertices.length >= 3 || name.trim() !== '' || photos.length > 0));

  const handleCloseForm = async () => {
    if (hasUnsavedChanges) {
      const leave = await confirm({
        variant: 'warning',
        title: existing ? 'Thoát mà chưa lưu thay đổi?' : 'Thoát mà chưa lưu vườn?',
        message: existing
          ? `Những gì bạn vừa sửa hoặc ảnh vừa chụp sẽ mất. Bấm "${saveLabel}" ở cuối trang nếu muốn giữ lại.`
          : 'Ranh và thông tin vừa nhập sẽ mất. Bấm "Lưu nháp" ở cuối trang nếu muốn giữ lại.',
        cancelText: 'Ở lại',
        confirmText: 'Thoát, không lưu',
      });
      if (!leave) return;
    }
    if (!openedId || hasUnsavedChanges) {
      clearPendingDraftVertices();
    }
    router.navigate('/(tabs)/map' as never);
  };

  // Nút quay lại của Android cũng phải hỏi như mũi tên trên màn hình
  const closeFormRef = useRef(handleCloseForm);
  useEffect(() => {
    closeFormRef.current = handleCloseForm;
  });
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        void closeFormRef.current();
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  // Tải signed URL xem trước cho các ảnh thực địa đã lưu trên Supabase Storage
  useEffect(() => {
    let active = true;
    const missingPreview = photos.filter((p) => !p.uri && p.storageKey);
    if (missingPreview.length === 0) return;

    void Promise.all(
      missingPreview.map(async (p) => ({
        id: p.id,
        uri: await resolveKycPreviewUri(p.storageKey),
      })),
    ).then((resolved) => {
      if (!active) return;
      const byId = new Map(resolved.filter((r) => r.uri).map((r) => [r.id, r.uri!]));
      if (byId.size === 0) return;
      setPhotos((prev) =>
        prev.map((item) => (byId.has(item.id) ? { ...item, uri: byId.get(item.id)! } : item)),
      );
    });

    return () => {
      active = false;
    };
  }, [photos]);

  const handleCaptureFieldPhoto = async () => {
    if (vertices.length < 3) {
      toast.warning('Chưa có ranh ruộng', 'Vẽ ranh trên bản đồ trước khi chụp ảnh.');
      return;
    }
    if (!gardenIdRef.current && !(await saveDraftBeforePhotos())) {
      return;
    }

    try {
      setCapturingPhoto(true);
      const captured = await captureFieldPhoto();
      if (!captured) {
        return;
      }

      void saveKycPreviewUri(captured.storageKey, captured.localUri);
      const inside = isPointInsideOrNearPolygon(captured.lat, captured.lng, vertices);

      const nextItem: GardenPhotoItem = {
        id: `photo-${Date.now()}`,
        storageKey: captured.storageKey,
        uri: captured.localUri,
        lat: captured.lat,
        lng: captured.lng,
        takenAt: captured.takenAt,
        insidePolygon: inside,
        persisted: false,
      };

      setPhotos((prev) => [...prev, nextItem]);

      if (inside) {
        toast.success('Đã lưu ảnh, GPS nằm trong ranh');
      } else {
        toast.warning('Ảnh chụp ngoài ranh ruộng', 'Ảnh này không được tính. Hãy vào ruộng rồi chụp lại.');
      }
    } catch (err) {
      toast.error(
        'Chưa lưu được ảnh thửa ruộng',
        extractApiErrorMessage(err, 'Kiểm tra Camera, GPS và kết nối mạng.'),
      );
    } finally {
      setCapturingPhoto(false);
    }
  };

  const toggleObstacle = (key: TerrainObstacle) => {
    setObstacles((prev) => (prev.includes(key) ? prev.filter((o) => o !== key) : [...prev, key]));
    setFieldErrors(({ obstacles: _removed, ...rest }) => rest);
  };

  const handleRemovePhoto = (photoId: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const validateBasicFields = (): boolean => {
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) {
      errs.name = 'Vui lòng nhập tên thửa ruộng / mảnh vườn (tối thiểu 2 ký tự).';
    }
    // Các mục còn lại đang khóa và giữ nguyên như đã duyệt nên không bắt khách điền
    if (lockedByOrder) {
      setFieldErrors(errs);
      return Object.keys(errs).length === 0;
    }
    if (!cropType.trim()) {
      errs.cropType = isOtherCrop ? 'Vui lòng ghi tên loại cây.' : 'Vui lòng chọn loại cây.';
    }
    // Quản lý có thể đã chốt "khó" mà không kèm vật cản: khách không đổi địa hình thì không bắt ghi
    if ((!approved || terrainChanged) && difficultTerrain && obstacles.length === 0 && !obstacleNote.trim()) {
      errs.obstacles = 'Vui lòng chọn hoặc ghi ít nhất một vật cản.';
    }
    if (!Number.isFinite(declaredNum) || declaredNum <= 0 || declaredNum > 5000) {
      errs.declaredArea = 'Vui lòng nhập diện tích khai báo hợp lệ (ha, lớn hơn 0).';
    }
    if (vertices.length < 3) {
      errs.boundary = 'Thửa ruộng phải có ranh giới tối thiểu 3 góc mốc trên bản đồ vệ tinh.';
    }
    if (!addressText.trim()) {
      errs.addressText = 'Vui lòng nhập địa chỉ xã/ấp hoặc mô tả vị trí thửa ruộng.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  /** BPMN 6.2: báo mọi mục chưa đạt, rồi đưa khách tới chỗ bổ sung mục đầu tiên */
  const showReviewIssues = async (issues: Record<string, string>) => {
    const lines = Object.values(issues).flatMap((text) => text.split('\n'));
    const needsKyc = 'KYC_REQUIRED' in issues;
    const needsRedraw = Object.keys(issues).some(
      (code) => code !== 'KYC_REQUIRED' && code !== 'INSUFFICIENT_GARDEN_PHOTOS',
    );
    const ok = await confirm({
      variant: 'warning',
      title: `${approved ? 'Chưa lưu được' : 'Chưa gửi duyệt được'}: ${lines.length} mục chưa đạt`,
      message: `${lines.map((line, i) => `${i + 1}. ${line}`).join('\n')}\n\n${
        approved
          ? 'Thay đổi chưa được lưu, vườn vẫn "Đã duyệt" như cũ. Bổ sung xong bạn lưu lại.'
          : 'Thông tin vườn đã được lưu. Bổ sung xong bạn gửi lại.'
      }`,
      cancelText: 'Để sau',
      confirmText: needsKyc ? 'Xác thực KYC' : needsRedraw ? 'Vẽ lại ranh' : 'Chụp thêm ảnh',
    });
    if (!ok) return;
    if (needsKyc) {
      router.push('/kyc');
    } else if (needsRedraw) {
      await handleRedrawOnMap();
    } else {
      await handleCaptureFieldPhoto();
    }
  };

  const saveGarden = async (submitForReview: boolean) => {
    if (lockedByOrder) {
      return upsertGarden({ ...existing, name, note, submitForReview: false });
    }

    // Khách tự ghi trùng tên có sẵn (vd "lúa") thì vẫn về đúng nhóm, vì giá bay tính theo nhóm cây
    const typedCrop = cropType.trim();
    const keptCrop =
      existing?.cropType === typedCrop
        ? { cropGroup: existing.cropGroup, cropType: typedCrop }
        : undefined;
    const knownCrop = CROP_OPTIONS.find(
      (o) => o.cropType.normalize('NFC').toLowerCase() === typedCrop.normalize('NFC').toLowerCase(),
    );
    // Vườn đã duyệt mà khách không đổi cây thì gửi lại đúng nhóm cũ, để không bị tính là đổi cây
    const crop = (approved ? (keptCrop ?? knownCrop) : (knownCrop ?? keptCrop)) ?? {
      cropGroup: 'OTHER' as const,
      cropType: typedCrop,
    };

    return upsertGarden({
      id: gardenIdRef.current,
      onCreated: handleCreated,
      name,
      cropGroup: crop.cropGroup,
      cropType: crop.cropType,
      declaredAreaHa: declaredNum,
      difficultTerrain,
      obstacles,
      obstacleNote,
      province,
      addressText,
      note,
      vertices,
      photos: checkedPhotos,
      submitForReview,
    });
  };

  /** BPMN 4.3: vườn mới phải lưu "Nháp" xong rồi mới chụp ảnh, để thoát app giữa chừng không mất ranh. */
  const saveDraftBeforePhotos = async (): Promise<boolean> => {
    if (!validateBasicFields()) {
      toast.error('Chưa chụp ảnh được', 'Điền đủ các mục báo đỏ để lưu nháp vườn trước khi chụp.');
      return false;
    }
    try {
      setSubmittingMode('draft');
      await saveGarden(false);
      toast.success('Đã lưu nháp vườn', 'Giờ bạn chụp ảnh tại ruộng.');
      return true;
    } catch (err) {
      toast.error('Chưa lưu nháp được nên chưa chụp ảnh', extractApiErrorMessage(err));
      return false;
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleSave = async (submitForReview: boolean) => {
    if (!validateBasicFields()) {
      toast.error('Thông tin chưa đầy đủ', 'Kiểm tra các mục báo đỏ trên biểu mẫu.');
      return;
    }

    try {
      setSubmittingMode(submitForReview ? 'submit' : 'draft');
      await saveGarden(submitForReview);

      toast.success(
        submitForReview ? 'Đã gửi duyệt thửa ruộng' : 'Đã lưu bản nháp thửa ruộng',
        submitForReview
          ? 'Quản lý sẽ kiểm tra và duyệt sớm nhất.'
          : 'Bạn có thể bổ sung ảnh và gửi duyệt sau.',
      );
      router.navigate('/(tabs)/map' as never);
    } catch (err) {
      const issues = extractReviewIssues(err);
      if (issues) {
        void showReviewIssues(issues);
        return;
      }
      toast.error(
        submitForReview ? 'Gửi duyệt thất bại' : 'Lưu bản nháp thất bại',
        extractApiErrorMessage(err),
      );
      // Trạng thái vườn có thể đã đổi trên máy chủ (vd đã gửi duyệt nhưng mất mạng lúc nhận trả lời)
      void hydrate(true);
    } finally {
      setSubmittingMode(null);
    }
  };

  /** BPMN 13.1–13.3: vườn đã duyệt thì lưu ngay, trừ khi đổi ranh, cây hoặc địa hình mới phải duyệt lại */
  const handleSaveApproved = async () => {
    if (!validateBasicFields()) {
      toast.error('Thông tin chưa đầy đủ', 'Kiểm tra các mục báo đỏ trên biểu mẫu.');
      return;
    }
    if (reviewTriggers.length > 0) {
      const ok = await confirm({
        variant: 'warning',
        title: 'Lưu và chờ duyệt lại?',
        message: `Bạn đã đổi ${reviewTriggers.join(', ')}. Vườn sẽ về "Chờ duyệt" và chưa đặt đơn được cho tới khi quản lý duyệt lại.`,
        cancelText: 'Xem lại',
        confirmText: 'Lưu và chờ duyệt',
      });
      if (!ok) return;
    }

    try {
      setSubmittingMode('submit');
      const saved = await saveGarden(false);
      if (saved.status === 'PENDING_REVIEW') {
        toast.success('Đã gửi duyệt lại', 'Quản lý duyệt xong bạn đặt đơn được như trước.');
      } else {
        toast.success('Đã lưu thay đổi', 'Vườn vẫn "Đã duyệt".');
      }
      router.navigate('/(tabs)/map' as never);
    } catch (err) {
      const issues = extractReviewIssues(err);
      if (issues) {
        void showReviewIssues(issues);
      } else {
        toast.error('Chưa lưu được thay đổi', extractApiErrorMessage(err));
      }
      // Vườn có thể vừa có đơn, hoặc ảnh đã gửi xong trước khi lỗi
      void hydrate(true);
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleWithdraw = async () => {
    if (!existing) return;
    const ok = await confirm({
      variant: 'warning',
      title: 'Rút vườn về để sửa?',
      message: 'Vườn sẽ về "Nháp" và quản lý ngừng duyệt. Sửa xong bạn cần gửi duyệt lại.',
      cancelText: 'Để chờ duyệt',
      confirmText: 'Rút về để sửa',
    });
    if (!ok) return;

    try {
      setWithdrawing(true);
      await withdrawGarden(existing.id);
      toast.success('Đã rút vườn về nháp', 'Sửa xong nhớ gửi duyệt lại.');
    } catch (err) {
      toast.error('Chưa rút được vườn', extractApiErrorMessage(err));
      void hydrate(true);
    } finally {
      setWithdrawing(false);
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    const ok = await confirm({
      variant: 'danger',
      icon: 'trash-outline',
      title: 'Xóa thửa ruộng?',
      message: `Bạn có chắc muốn xóa "${existing.name}" khỏi danh sách ruộng không?`,
      cancelText: 'Hủy',
      confirmText: 'Xóa',
    });
    if (!ok) return;

    try {
      await deleteGarden(existing.id);
      toast.success('Đã xóa thửa ruộng');
      router.navigate('/(tabs)/map' as never);
    } catch (err) {
      toast.error('Không thể xóa thửa ruộng', extractApiErrorMessage(err));
    }
  };

  // Lưu khi ảnh chưa tải xong thì vườn sẽ thiếu ảnh đó
  const saveLocked = submittingMode !== null || capturingPhoto;

  const statusMeta = existing ? GARDEN_STATUS_META[existing.status] : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* iPhone: không cho vuốt thoát khi còn thay đổi chưa lưu, để khách đi qua câu hỏi ở mũi tên */}
      <Stack.Screen options={{ gestureEnabled: !hasUnsavedChanges }} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={() => void handleCloseForm()}
            accessibilityRole="button"
            accessibilityLabel="Quay lại bản đồ ruộng"
            style={styles.iconBtn}
          >
            <Ionicons name="arrow-back" size={22} color={UI.color.text} />
          </Pressable>

          <Text style={styles.topBarTitle} numberOfLines={1}>
            {existing ? 'Chi tiết & Cập nhật ruộng' : 'Khai báo thửa ruộng mới'}
          </Text>

          {existing ? (
            <Pressable
              onPress={() => {
                void handleDelete();
              }}
              accessibilityRole="button"
              accessibilityLabel="Xóa thửa ruộng"
              style={styles.iconBtn}
            >
              <Ionicons name="trash-outline" size={20} color={UI.color.danger} />
            </Pressable>
          ) : (
            <View style={styles.iconBtnPlaceholder} />
          )}
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {existing && statusMeta ? (
            <View style={[styles.statusHeaderCard, { backgroundColor: statusMeta.bgColor }]}>
              <View style={styles.statusHeaderTop}>
                <Text style={[styles.statusHeaderBadge, { color: statusMeta.color }]}>
                  Trạng thái: {statusMeta.label}
                </Text>
              </View>
              {existing.status === 'REJECTED' && existing.rejectionReason ? (
                <Text style={styles.rejectReasonBody}>
                  Lý do cần chỉnh sửa: {existing.rejectionReason}
                </Text>
              ) : null}
              {existing.terrainNotice ? (
                <Text style={styles.underReviewBody}>{existing.terrainNotice}</Text>
              ) : null}
              {lockedByOrder ? (
                <Text style={styles.underReviewBody}>
                  Vườn đang có đơn nên chỉ sửa được tên và ghi chú. Đơn kết thúc rồi bạn sửa các mục khác.
                </Text>
              ) : approved ? (
                <Text style={styles.underReviewBody}>
                  Đổi ranh, loại cây hoặc địa hình thì vườn phải duyệt lại. Sửa mục khác thì lưu ngay.
                </Text>
              ) : null}
              {underReview ? (
                <Text style={styles.underReviewBody}>
                  Quản lý đang xem vườn này nên chưa sửa được. Muốn sửa, bạn rút vườn về nháp rồi gửi duyệt lại.
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* NHÓM 1: DỮ LIỆU ĐO RANH VỆ TINH */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>1. Ranh giới đo trên bản đồ vệ tinh</Text>
              {detailsLocked ? null : (
                <Pressable
                  onPress={() => {
                    void handleRedrawOnMap();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Chỉnh sửa ranh ruộng trên bản đồ vệ tinh"
                  style={({ pressed }) => [styles.redrawBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="map-outline" size={15} color={AgriColors.primary} />
                  <Text style={styles.redrawBtnText}>
                    {vertices.length >= 3 ? 'Vẽ lại ranh' : 'Mở bản đồ vẽ'}
                  </Text>
                </Pressable>
              )}
            </View>

            <View style={styles.telemetrySummaryBox}>
              <View style={styles.telemetryItem}>
                <Text style={styles.telemetryLabel}>Diện tích đo ranh</Text>
                <Text style={styles.telemetryPrimaryValue}>
                  {formatAreaHaDisplay(measuredAreaHa)}
                </Text>
              </View>
              <View style={styles.telemetryDivider} />
              <View style={styles.telemetryItem}>
                <Text style={styles.telemetryLabel}>Chu vi / Mốc</Text>
                <Text style={styles.telemetrySecondaryValue}>
                  {perimeterM} m • {vertices.length} góc
                </Text>
              </View>
            </View>

            {vertices.length >= 3 ? (
              <Text style={styles.coordCaption}>
                Tâm thửa ruộng: {centroid.lat.toFixed(5)}, {centroid.lng.toFixed(5)}
              </Text>
            ) : null}
            {fieldErrors.boundary ? (
              <Text style={styles.errorText}>{fieldErrors.boundary}</Text>
            ) : null}
          </View>

          {/* NHÓM 2: THÔNG TIN CANH TÁC & ĐỊA HÌNH */}
          <View
            style={[styles.card, underReview && styles.readOnly]}
            pointerEvents={underReview ? 'none' : 'auto'}
          >
            <Text style={styles.sectionTitle}>2. Thông tin thửa ruộng & cây trồng</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Tên thửa ruộng / mảnh vườn *</Text>
              <TextInput
                style={styles.input}
                placeholder="Ví dụ: Ruộng Gò Cao - Khu A"
                placeholderTextColor="#9CA3AF"
                value={name}
                onChangeText={setName}
              />
              {fieldErrors.name ? <Text style={styles.errorText}>{fieldErrors.name}</Text> : null}
            </View>

            <View
              style={[styles.lockableGroup, lockedByOrder && styles.readOnly]}
              pointerEvents={lockedByOrder ? 'none' : 'auto'}
            >
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Loại cây *</Text>
                <View style={styles.cropGroupWrap}>
                  {CROP_OPTIONS.map((option) => (
                    <ChoiceChip
                      key={option.cropType}
                      label={option.cropType}
                      selected={!isOtherCrop && cropType === option.cropType}
                      onPress={() => {
                        setIsOtherCrop(false);
                        setCropType(option.cropType);
                        setFieldErrors(({ cropType: _removed, ...rest }) => rest);
                      }}
                    />
                  ))}
                  <ChoiceChip
                    label="Cây khác"
                    selected={isOtherCrop}
                    onPress={() => {
                      if (isOtherCrop) return;
                      setIsOtherCrop(true);
                      setCropType('');
                      setFieldErrors(({ cropType: _removed, ...rest }) => rest);
                    }}
                  />
                </View>
                {isOtherCrop ? (
                  <TextInput
                    style={[styles.input, { marginTop: 8 }]}
                    placeholder="Ví dụ: Mít, thanh long, cà phê..."
                    placeholderTextColor="#9CA3AF"
                    accessibilityLabel="Ghi tên loại cây"
                    maxLength={120}
                    value={cropType}
                    onChangeText={(text) => {
                      setCropType(text);
                      setFieldErrors(({ cropType: _removed, ...rest }) => rest);
                    }}
                  />
                ) : null}
                {fieldErrors.cropType ? (
                  <Text style={styles.errorText}>{fieldErrors.cropType}</Text>
                ) : null}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Diện tích khai báo (ha) *</Text>
                <View style={styles.areaInputRow}>
                  <TextInput
                    style={[styles.input, styles.areaInputFlex]}
                    placeholder="Tự điền từ bản đồ hoặc nhập (ha)"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="decimal-pad"
                    value={declaredAreaStr}
                    onChangeText={handleChangeDeclaredArea}
                  />
                  {measuredAreaHa > 0 ? (
                    <Pressable
                      onPress={handleSyncAreaFromMap}
                      accessibilityRole="button"
                      accessibilityLabel="Lấy lại diện tích đo từ bản đồ"
                      style={({ pressed }) => [styles.syncAreaBtn, pressed && styles.pressed]}
                    >
                      <Ionicons name="sync-outline" size={16} color={AgriColors.primary} />
                      <Text style={styles.syncAreaBtnText}>Lấy theo bản đồ</Text>
                    </Pressable>
                  ) : null}
                </View>
                {measuredAreaHa > 0 ? (
                  <Text style={styles.areaMeasureHint}>
                    Số đo từ ranh bản đồ: {measuredAreaHa.toFixed(3)} ha
                  </Text>
                ) : null}
                {fieldErrors.declaredArea ? (
                  <Text style={styles.errorText}>{fieldErrors.declaredArea}</Text>
                ) : null}

                {mismatch.flagged ? (
                  <View style={styles.mismatchWarningBox}>
                    <Ionicons name="warning-outline" size={18} color="#B45309" />
                    <Text style={styles.mismatchWarningText}>
                      Diện tích khai báo đang lệch {Math.round(mismatch.ratio * 100)}% so với số đo từ
                      ranh vệ tinh ({measuredAreaHa.toFixed(3)} ha), vượt ngưỡng 20%.
                      Bạn vẫn gửi được nhưng hồ sơ sẽ gắn cờ để Quản lý kiểm tra lại ranh.
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.terrainSwitchBox}>
                <View style={styles.terrainTextWrap}>
                  <Text style={styles.terrainTitle}>Địa hình khó bay</Text>
                  <Text style={styles.terrainDesc}>
                    Bật nếu ruộng có dây điện, cây cao, kênh mương hoặc nằm sát nhà dân.
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Địa hình khó bay"
                  value={difficultTerrain}
                  onValueChange={setDifficultTerrain}
                  trackColor={{ false: '#CBD5E1', true: '#2DD4BF' }}
                  thumbColor={difficultTerrain ? '#0F766E' : '#F8FAFC'}
                />
              </View>

              {difficultTerrain ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Ruộng có vật cản nào? (chọn hoặc tự ghi) *</Text>
                  <View style={styles.cropGroupWrap}>
                    {TERRAIN_OBSTACLE_OPTIONS.map((option) => (
                      <ChoiceChip
                        key={option.key}
                        label={option.label}
                        selected={obstacles.includes(option.key)}
                        onPress={() => toggleObstacle(option.key)}
                      />
                    ))}
                  </View>
                  <TextInput
                    style={[styles.input, styles.multilineInput]}
                    placeholder="Ghi rõ vật cản, ví dụ: dây điện chạy ngang góc phía đông, trụ viễn thông giữa ruộng"
                    placeholderTextColor="#9CA3AF"
                    accessibilityLabel="Ghi rõ vật cản"
                    multiline
                    maxLength={300}
                    value={obstacleNote}
                    onChangeText={(text) => {
                      setObstacleNote(text);
                      setFieldErrors(({ obstacles: _removed, ...rest }) => rest);
                    }}
                  />
                  {fieldErrors.obstacles ? (
                    <Text style={styles.errorText}>{fieldErrors.obstacles}</Text>
                  ) : null}
                  <View style={styles.mismatchWarningBox}>
                    <Ionicons name="cash-outline" size={18} color="#B45309" />
                    <Text style={styles.mismatchWarningText}>
                      {surchargeQuery.data !== undefined
                        ? `Phụ phí dự kiến ${Math.round(surchargeQuery.data * 100)}% phí bay. `
                        : 'Ruộng khó bay có thêm phụ phí, tính theo phí bay. '}
                      Quản lý sẽ xem ảnh và xác nhận trước khi tính.
                    </Text>
                  </View>
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Tỉnh / Thành phố</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Tự động điền từ tọa độ ruộng hoặc tự nhập"
                  placeholderTextColor="#9CA3AF"
                  value={province}
                  onChangeText={setProvince}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Địa chỉ xã / ấp / vị trí ruộng *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ấp / Xã / Huyện hoặc điểm nhận diện bờ kênh"
                  placeholderTextColor="#9CA3AF"
                  value={addressText}
                  onChangeText={setAddressText}
                />
                {fieldErrors.addressText ? (
                  <Text style={styles.errorText}>{fieldErrors.addressText}</Text>
                ) : null}
              </View>

            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Ghi chú điểm tập kết / nguồn nước (tùy chọn)</Text>
              <TextInput
                style={[styles.input, styles.multilineInput]}
                placeholder="Ví dụ: Xe bán tải vào tận bờ Tây, có mương nước sạch pha thuốc..."
                placeholderTextColor="#9CA3AF"
                multiline
                numberOfLines={3}
                value={note}
                onChangeText={setNote}
              />
            </View>
          </View>

          {/* NHÓM 3: CHỤP ẢNH THỰC ĐỊA BẰNG CAMERA APP */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>
                3. Ảnh chụp thực địa ({insidePhotosCount}/{MIN_GARDEN_PHOTOS} ảnh)
              </Text>
            </View>
            {detailsLocked ? null : (
              <>
                <Text style={styles.photoRuleHint}>
                  Đứng trong ruộng và chụp tối thiểu {MIN_GARDEN_PHOTOS} ảnh. Nhớ bật GPS: chỉ ảnh chụp trong ranh mới được tính.
                </Text>

                <Pressable
                  disabled={saveLocked}
                  onPress={() => void handleCaptureFieldPhoto()}
                  accessibilityRole="button"
                  accessibilityLabel="Chụp ảnh thực địa thửa ruộng bằng Camera"
                  style={({ pressed }) => [styles.cameraCaptureBtn, pressed && styles.pressed]}
                >
                  {capturingPhoto ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="camera" size={20} color="#FFFFFF" />
                  )}
                  <Text style={styles.cameraCaptureText}>
                    {capturingPhoto
                      ? 'Đang lấy GPS và tải ảnh lên...'
                      : submittingMode === 'draft'
                        ? 'Đang lưu nháp vườn...'
                        : 'Mở Camera chụp ảnh thực địa'}
                  </Text>
                </Pressable>
              </>
            )}

            {photos.length > 0 ? (
              <View style={styles.photoList}>
                {checkedPhotos.map((photo, index) => (
                  <View key={photo.id} style={styles.photoRow}>
                    <Pressable
                      onPress={() => setPreviewUri(photo.uri)}
                      accessibilityRole="button"
                      accessibilityLabel={`Xem phóng to ảnh thực địa ${index + 1}`}
                    >
                      <Image source={{ uri: photo.uri }} style={styles.photoThumb} />
                    </Pressable>

                    <View style={styles.photoMetaWrap}>
                      <View style={styles.photoBadgeRow}>
                        {photo.insidePolygon ? (
                          <View style={[styles.gpsCheckBadge, styles.gpsInsideBadge]}>
                            <Ionicons name="checkmark-circle" size={13} color="#0F766E" />
                            <Text style={[styles.gpsCheckText, { color: '#0F766E' }]}>Trong ranh</Text>
                          </View>
                        ) : (
                          <View style={[styles.gpsCheckBadge, styles.gpsOutsideBadge]}>
                            <Ionicons name="close-circle" size={13} color="#B91C1C" />
                            <Text style={[styles.gpsCheckText, { color: '#B91C1C' }]}>
                              {photo.lat !== null && photo.lng !== null && vertices.length >= 3
                                ? `Ngoài ranh, cách ${formatDistance(
                                    distanceToBoundaryMeters(photo.lat, photo.lng, vertices),
                                  )}`
                                : 'Chưa có GPS'}
                            </Text>
                          </View>
                        )}
                      </View>

                      <Text style={styles.photoTimeText}>
                        Chụp lúc: {new Date(photo.takenAt).toLocaleString('vi-VN')}
                      </Text>
                    </View>

                    {detailsLocked ? null : (
                      <Pressable
                        onPress={() => handleRemovePhoto(photo.id)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Xóa ảnh thực địa ${index + 1}`}
                        style={styles.removePhotoBtn}
                      >
                        <Ionicons name="close-circle" size={22} color="#94A3B8" />
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {/* CỤM NÚT LƯU NHÁP & GỬI DUYỆT ONLINE */}
          {underReview ? (
            <Pressable
              disabled={withdrawing}
              onPress={() => void handleWithdraw()}
              accessibilityRole="button"
              accessibilityLabel="Rút vườn đang chờ duyệt về nháp"
              style={({ pressed }) => [styles.draftBtn, styles.withdrawBtn, pressed && styles.pressed]}
            >
              {withdrawing ? (
                <ActivityIndicator size="small" color={AgriColors.primary} />
              ) : (
                <Ionicons name="arrow-undo-outline" size={18} color={AgriColors.primary} />
              )}
              <Text style={styles.draftBtnText}>Rút về để sửa</Text>
            </Pressable>
          ) : approved ? (
            <Pressable
              disabled={saveLocked}
              onPress={() => void handleSaveApproved()}
              accessibilityRole="button"
              accessibilityLabel="Lưu thay đổi vườn đã duyệt"
              style={({ pressed }) => [
                styles.submitReviewBtn,
                styles.withdrawBtn,
                pressed && styles.pressed,
                capturingPhoto && styles.saveLocked,
              ]}
            >
              {submittingMode !== null ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="save-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.submitReviewText}>{saveLabel}</Text>
            </Pressable>
          ) : (
            <View style={styles.bottomActionsRow}>
              <Pressable
                disabled={saveLocked}
                onPress={() => void handleSave(false)}
                accessibilityRole="button"
                accessibilityLabel="Lưu bản nháp thửa ruộng"
                style={({ pressed }) => [
                  styles.draftBtn,
                  pressed && styles.pressed,
                  capturingPhoto && styles.saveLocked,
                ]}
              >
                {submittingMode === 'draft' ? (
                  <ActivityIndicator size="small" color={AgriColors.primary} />
                ) : (
                  <Ionicons name="bookmark-outline" size={18} color={AgriColors.primary} />
                )}
                <Text style={styles.draftBtnText}>Lưu nháp</Text>
              </Pressable>

              <Pressable
                disabled={saveLocked}
                onPress={() => void handleSave(true)}
                accessibilityRole="button"
                accessibilityLabel="Gửi hồ sơ ruộng chờ duyệt online"
                style={({ pressed }) => [
                  styles.submitReviewBtn,
                  pressed && styles.pressed,
                  capturingPhoto && styles.saveLocked,
                ]}
              >
                {submittingMode === 'submit' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
                )}
                <Text style={styles.submitReviewText}>Gửi duyệt online</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ImagePreviewModal
        visible={Boolean(previewUri)}
        uri={previewUri}
        title="Ảnh thực địa thửa ruộng"
        onClose={() => setPreviewUri(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPlaceholder: {
    width: 44,
    height: 44,
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
    gap: 14,
  },
  statusHeaderCard: {
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  statusHeaderTop: {
    gap: 2,
  },
  statusHeaderBadge: {
    fontSize: 13,
    fontWeight: '800',
  },
  rejectReasonBody: {
    fontSize: 12,
    fontWeight: '600',
    color: '#991B1B',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  redrawBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  redrawBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  telemetrySummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#0F766E',
  },
  telemetryItem: {
    flex: 1,
    gap: 2,
  },
  telemetryDivider: {
    width: 1,
    height: 34,
    backgroundColor: 'rgba(148, 163, 184, 0.3)',
    marginHorizontal: 12,
  },
  telemetryLabel: {
    fontSize: 11,
    color: '#94A3B8',
  },
  telemetryPrimaryValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#2DD4BF',
  },
  telemetrySecondaryValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  coordCaption: {
    fontSize: 12,
    color: '#64748B',
  },
  fieldGroup: {
    gap: 6,
  },
  labelWithActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  areaInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  areaInputFlex: {
    flex: 1,
    minWidth: 0,
  },
  syncAreaBtn: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  syncAreaBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  areaMeasureHint: {
    fontSize: 12,
    color: '#64748B',
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  multilineInput: {
    minHeight: 78,
    textAlignVertical: 'top',
  },
  cropGroupWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cropGroupChip: {
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropGroupChipSelected: {
    backgroundColor: '#F0FDFA',
    borderColor: '#0F766E',
  },
  cropGroupChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  cropGroupChipTextSelected: {
    color: '#0F766E',
  },
  mismatchWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  mismatchWarningText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#92400E',
  },
  terrainSwitchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  terrainTextWrap: {
    flex: 1,
    gap: 2,
  },
  terrainTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  terrainDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
  },
  photoRuleHint: {
    fontSize: 12,
    lineHeight: 18,
    color: '#475569',
  },
  cameraCaptureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    paddingHorizontal: 14,
  },
  cameraCaptureText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  photoList: {
    gap: 10,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  photoThumb: {
    width: 60,
    height: 60,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  photoMetaWrap: {
    flex: 1,
    gap: 3,
  },
  photoBadgeRow: {
    flexDirection: 'row',
  },
  gpsCheckBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  gpsInsideBadge: {
    backgroundColor: '#CCFBF1',
  },
  gpsOutsideBadge: {
    backgroundColor: '#FEE2E2',
  },
  gpsCheckText: {
    fontSize: 11,
    fontWeight: '700',
  },
  photoCoordText: {
    fontSize: 11,
    color: '#334155',
  },
  photoTimeText: {
    fontSize: 11,
    color: '#64748B',
  },
  removePhotoBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  underReviewBody: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    color: UI.color.text,
  },
  lockableGroup: {
    gap: 12,
  },
  readOnly: {
    opacity: 0.7,
  },
  withdrawBtn: {
    flex: 0,
  },
  saveLocked: {
    opacity: 0.5,
  },
  draftBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: AgriColors.primary,
  },
  draftBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  submitReviewBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: AgriColors.primary,
  },
  submitReviewText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  errorText: {
    fontSize: 12,
    color: UI.color.dangerText,
  },
  pressed: {
    opacity: 0.8,
  },
});
