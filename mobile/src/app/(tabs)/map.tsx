import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  DjiFieldMapCanvas,
  type DjiFieldMapCanvasHandle,
  type MapLayerMode,
} from '../../components/garden/DjiFieldMapCanvas';
import { checkGardenBoundaryApi, type BoundaryCheckApiResponse } from '../../api/garden';
import { extractApiErrorMessage } from '../../api/partner';
import { GardenAreaModal } from '../../components/garden/GardenAreaModal';
import { GardenAddressModal } from '../../components/garden/GardenAddressModal';
import { AgriColors } from '../../constants/theme';
import { useGardenStore } from '../../features/garden/gardenStore';
import {
  calculatePolygonAreaHa,
  calculatePolygonAreaM2,
  calculatePolygonPerimeterM,
  formatAreaHaDisplay,
  verticesToGeoJson,
} from '../../features/garden/geoUtils';
import {
  getBestCurrentLocation,
  locateGardenAddress,
  searchVietnamPlaces,
  type PlaceSuggestion,
} from '../../features/garden/locationHelper';
import {
  CROP_GROUP_LABELS,
  GARDEN_STATUS_META,
  MIN_GARDEN_PHOTOS,
  type GardenAddress,
  type GardenRecord,
  type GardenStatus,
  type LatLngPoint,
} from '../../features/garden/types';
import { confirm, toast } from '../../ui/feedback';
import { UI } from '../../ui/tokens';

type FilterTabKey = 'ALL' | GardenStatus;

const FILTER_TABS: { key: FilterTabKey; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'APPROVED', label: 'Đã duyệt' },
  { key: 'PENDING_REVIEW', label: 'Chờ duyệt' },
  { key: 'DRAFT', label: 'Bản nháp' },
  { key: 'REJECTED', label: 'Từ chối' },
];

function areVerticesEqual(a: LatLngPoint[], b: LatLngPoint[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].lat.toFixed(6) !== b[i].lat.toFixed(6) || a[i].lng.toFixed(6) !== b[i].lng.toFixed(6)) {
      return false;
    }
  }
  return true;
}

export default function FieldManagementMapTab() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const mapRef = useRef<DjiFieldMapCanvasHandle | null>(null);

  const compactDrawerHeight = Math.round(
    Math.min(340, Math.max(230, windowHeight * 0.34)),
  );
  const expandedDrawerHeight = Math.round(
    Math.min(windowHeight * 0.78, Math.max(compactDrawerHeight + 180, windowHeight - insets.top - 120)),
  );

  const gardens = useGardenStore((s) => s.gardens);
  const hydrated = useGardenStore((s) => s.hydrated);
  const hydrate = useGardenStore((s) => s.hydrate);
  const pendingDraftVertices = useGardenStore((s) => s.pendingDraftVertices);
  const editingBoundaryGardenId = useGardenStore((s) => s.editingBoundaryGardenId);
  const redrawRequestToken = useGardenStore((s) => s.redrawRequestToken);
  const redrawCameFromForm = useGardenStore((s) => s.redrawCameFromForm);
  const consumeRedrawRequest = useGardenStore((s) => s.consumeRedrawRequest);
  const pendingDeclaredAreaHa = useGardenStore((s) => s.pendingDeclaredAreaHa);
  const applyBoundaryDraft = useGardenStore((s) => s.applyBoundaryDraft);
  const cancelBoundaryRedraw = useGardenStore((s) => s.cancelBoundaryRedraw);
  const clearPendingDraftVertices = useGardenStore((s) => s.clearPendingDraftVertices);

  const setNewGardenAddress = useGardenStore((s) => s.setNewGardenAddress);

  const [layerMode, setLayerMode] = useState<MapLayerMode>('satellite');
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const drawerExpandedRef = useRef(false);
  const drawerHeightAnim = useRef(new Animated.Value(compactDrawerHeight)).current;
  const drawerHeightRef = useRef(compactDrawerHeight);
  const dragStartHeightRef = useRef(compactDrawerHeight);

  const snapDrawer = useCallback(
    (expand: boolean) => {
      const target = expand ? expandedDrawerHeight : compactDrawerHeight;
      drawerExpandedRef.current = expand;
      drawerHeightRef.current = target;
      setDrawerExpanded(expand);
      Animated.spring(drawerHeightAnim, {
        toValue: target,
        useNativeDriver: false,
        tension: 65,
        friction: 11,
      }).start();
    },
    [compactDrawerHeight, expandedDrawerHeight, drawerHeightAnim],
  );

  useEffect(() => {
    const target = drawerExpandedRef.current ? expandedDrawerHeight : compactDrawerHeight;
    drawerHeightRef.current = target;
    drawerHeightAnim.setValue(target);
  }, [compactDrawerHeight, expandedDrawerHeight, drawerHeightAnim]);

  const drawerPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          drawerHeightAnim.stopAnimation((val) => {
            drawerHeightRef.current = val;
            dragStartHeightRef.current = val;
          });
        },
        onPanResponderMove: (_evt, gesture) => {
          const minH = compactDrawerHeight - 24;
          const maxH = expandedDrawerHeight + 24;
          const next = Math.max(minH, Math.min(maxH, dragStartHeightRef.current - gesture.dy));
          drawerHeightRef.current = next;
          drawerHeightAnim.setValue(next);
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (Math.abs(gesture.dy) < 6 && Math.abs(gesture.dx) < 6) {
            snapDrawer(!drawerExpandedRef.current);
            return;
          }
          if (gesture.vy < -0.35) {
            snapDrawer(true);
            return;
          }
          if (gesture.vy > 0.35) {
            snapDrawer(false);
            return;
          }
          const midpoint = (compactDrawerHeight + expandedDrawerHeight) / 2;
          snapDrawer(drawerHeightRef.current >= midpoint);
        },
        onPanResponderTerminate: () => {
          const midpoint = (compactDrawerHeight + expandedDrawerHeight) / 2;
          snapDrawer(drawerHeightRef.current >= midpoint);
        },
      }),
    [compactDrawerHeight, expandedDrawerHeight, drawerHeightAnim, snapDrawer],
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterTabKey>('ALL');
  const [selectedGardenId, setSelectedGardenId] = useState<string | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [placeResults, setPlaceResults] = useState<PlaceSuggestion[]>([]);

  const [addressModalVisible, setAddressModalVisible] = useState(false);
  const [locatingAddress, setLocatingAddress] = useState(false);
  /** Tăng khi mở hoặc hủy bước nhập địa chỉ, để bỏ qua kết quả tìm vị trí về trễ */
  const addressRequestRef = useRef(0);

  const [areaModalVisible, setAreaModalVisible] = useState(false);
  const [checkingBoundary, setCheckingBoundary] = useState(false);
  const [boundaryResult, setBoundaryResult] = useState<BoundaryCheckApiResponse | null>(null);
  const [boundaryError, setBoundaryError] = useState<string | null>(null);
  /** Tăng khi mở hoặc đóng bước xác nhận diện tích, để bỏ qua kết quả kiểm tra ranh về trễ */
  const boundaryRequestRef = useRef(0);

  const [isDrawing, setIsDrawing] = useState(false);
  const [draftVertices, setDraftVertices] = useState<LatLngPoint[]>([]);
  const initialDrawVerticesRef = useRef<LatLngPoint[]>([]);
  const cameFromFormRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      void hydrate(true);
    }, [hydrate]),
  );

  // Khi người dùng bấm "Vẽ lại ranh" từ màn Form (cả tạo mới lẫn sửa ruộng đã duyệt):
  // Tự động nạp sẵn bản sao lưu tạm của đa giác cũ lên bản đồ và căn khung hình đúng thửa ruộng đó
  // Có thể có nhiều màn Map trong ngăn xếp: chỉ màn đang hiện được nhận, và mỗi yêu cầu chỉ nhận một lần
  useFocusEffect(useCallback(() => {
    if (redrawRequestToken === 0) {
      return;
    }
    consumeRedrawRequest();

    const workingCopy = pendingDraftVertices.map((v) => ({ lat: v.lat, lng: v.lng }));
    initialDrawVerticesRef.current = workingCopy.map((v) => ({ lat: v.lat, lng: v.lng }));
    cameFromFormRef.current = redrawCameFromForm;
    setDraftVertices(workingCopy);
    setIsDrawing(true);
    snapDrawer(false);

    if (workingCopy.length > 0) {
      setTimeout(() => {
        mapRef.current?.fitVertices(workingCopy);
      }, 240);
    }
  }, [redrawRequestToken, redrawCameFromForm, pendingDraftVertices, snapDrawer, consumeRedrawRequest]));

  // Khi mở tab lần đầu: nếu đã có ruộng thì bay tới thửa đầu tiên, nếu chưa có thì thử lấy GPS nhẹ nhàng (nếu đã cấp quyền)
  const initialPositionedRef = useRef(false);
  useEffect(() => {
    if (!hydrated || initialPositionedRef.current) return;
    initialPositionedRef.current = true;

    if (gardens.length > 0) {
      setSelectedGardenId(gardens[0].id);
      setTimeout(() => {
        mapRef.current?.fitAllGardens();
      }, 300);
      return;
    }

    void (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const fix = await getBestCurrentLocation(3000);
          mapRef.current?.setUserLocationMarker(
            fix.lat,
            fix.lng,
            true,
            fix.accuracyMeters,
          );
        }
      } catch {
        // Bỏ qua nếu chưa bật GPS
      }
    })();
  }, [hydrated, gardens]);

  const filteredGardens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return gardens.filter((g) => {
      if (statusFilter !== 'ALL' && g.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.cropType.toLowerCase().includes(q) ||
        g.province.toLowerCase().includes(q) ||
        g.addressText.toLowerCase().includes(q)
      );
    });
  }, [gardens, searchQuery, statusFilter]);

  const totalAreaHa = useMemo(
    () => gardens.reduce((sum, g) => sum + (g.measuredAreaHa || 0), 0),
    [gardens],
  );

  const draftAreaHa = useMemo(
    () => calculatePolygonAreaHa(draftVertices),
    [draftVertices],
  );
  const draftAreaM2 = useMemo(
    () => Math.round(calculatePolygonAreaM2(draftVertices)),
    [draftVertices],
  );
  const draftPerimeterM = useMemo(
    () => calculatePolygonPerimeterM(draftVertices),
    [draftVertices],
  );

  const handleLocateMe = async () => {
    try {
      setLocatingGps(true);
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        toast.error('Chưa cấp quyền vị trí GPS', 'Bật quyền vị trí để bay tới thửa ruộng.');
        return;
      }
      const fix = await getBestCurrentLocation(4500);
      mapRef.current?.setUserLocationMarker(
        fix.lat,
        fix.lng,
        true,
        fix.accuracyMeters,
      );
      if (fix.accuracyMeters != null && fix.accuracyMeters > 40) {
        toast.warning(`Tín hiệu GPS yếu (±${fix.accuracyMeters} m)`, 'Thử tìm tên xã/huyện trên thanh tìm kiếm.');
      } else if (fix.accuracyMeters != null) {
        toast.success(`Đã khóa GPS chuẩn (±${fix.accuracyMeters} m)`);
      }
    } catch {
      toast.error('Không lấy được tọa độ GPS', 'Kiểm tra dịch vụ định vị trên máy.');
    } finally {
      setLocatingGps(false);
    }
  };

  const handleSearchPlaceOnMap = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setPlaceResults([]);
      return;
    }
    try {
      setSearchingPlace(true);
      const found = await searchVietnamPlaces(q);
      setPlaceResults(found);
      if (found.length === 0) {
        toast.info('Không tìm thấy địa danh', 'Thử nhập rõ tên xã, huyện, tỉnh.');
      }
    } catch {
      toast.error('Không tra cứu được địa danh', 'Kiểm tra kết nối mạng rồi thử lại.');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleSelectPlace = (place: PlaceSuggestion) => {
    setPlaceResults([]);
    snapDrawer(false);
    mapRef.current?.flyTo(place.lat, place.lng, 16);
  };

  const handleOpenAddressStep = () => {
    addressRequestRef.current += 1;
    setLocatingAddress(false);
    setPlaceResults([]);
    setAddressModalVisible(true);
  };

  const handleCancelAddressStep = () => {
    addressRequestRef.current += 1;
    setLocatingAddress(false);
    setAddressModalVisible(false);
  };

  const handleSubmitAddress = async (address: GardenAddress) => {
    const requestId = ++addressRequestRef.current;
    setLocatingAddress(true);
    const found = await locateGardenAddress(address);
    if (requestId !== addressRequestRef.current) return;

    setLocatingAddress(false);
    setAddressModalVisible(false);
    startNewDrawing(address);
    if (found) {
      mapRef.current?.flyTo(found.lat, found.lng, found.zoom);
    } else {
      toast.info('Chưa tìm thấy vị trí theo địa chỉ', 'Bấm GPS nếu bạn đang ở vườn, hoặc tự kéo bản đồ tới vườn.');
    }
  };

  const startNewDrawing = (address: GardenAddress) => {
    clearPendingDraftVertices();
    setNewGardenAddress(address);
    initialDrawVerticesRef.current = [];
    cameFromFormRef.current = false;
    setDraftVertices([]);
    setIsDrawing(true);
    snapDrawer(false);
  };

  const performCancelDrawing = () => {
    const returnToForm = cameFromFormRef.current;
    const returningToEditId = editingBoundaryGardenId;
    cameFromFormRef.current = false;
    setIsDrawing(false);

    if (returnToForm) {
      // Giữ nguyên pendingDraftVertices (ranh gốc trước khi bấm Vẽ lại), không xóa mất bản gốc
      cancelBoundaryRedraw();
      setDraftVertices(initialDrawVerticesRef.current);
      router.push(
        (returningToEditId
          ? { pathname: '/garden/garden-form', params: { id: returningToEditId } }
          : { pathname: '/garden/garden-form' }) as never,
      );
    } else {
      setDraftVertices([]);
      initialDrawVerticesRef.current = [];
    }
  };

  const handleCancelDrawing = async () => {
    const hasUnsavedBoundaryEdits = !areVerticesEqual(
      draftVertices,
      initialDrawVerticesRef.current,
    );
    if (!hasUnsavedBoundaryEdits) {
      performCancelDrawing();
      return;
    }

    const ok = await confirm({
      variant: 'warning',
      title: 'Hủy thay đổi ranh?',
      message: 'Các thay đổi ranh chưa áp dụng sẽ bị bỏ qua và giữ nguyên đa giác cũ trước đó.',
      cancelText: 'Tiếp tục vẽ',
      confirmText: 'Hủy thay đổi',
    });
    if (ok) {
      performCancelDrawing();
    }
  };

  const handleUndoVertex = () => {
    setDraftVertices((prev) => prev.slice(0, -1));
  };

  const handleClearVertices = async () => {
    if (draftVertices.length === 0) return;

    const ok = await confirm({
      variant: 'danger',
      icon: 'trash-outline',
      title: 'Xóa toàn bộ ranh đang vẽ?',
      message: 'Tất cả điểm mốc trên bản đồ sẽ bị xóa sạch để bạn chấm lại đa giác mới từ đầu.',
      cancelText: 'Giữ lại',
      confirmText: 'Xóa hết',
    });
    if (ok) {
      setDraftVertices([]);
      toast.info('Đã xóa ranh tạm', 'Bạn có thể chấm lại các góc ruộng mới.');
    }
  };

  const handleFinishDrawing = () => {
    if (draftVertices.length < 3) {
      toast.warning('Cần tối thiểu 3 điểm góc ruộng', 'Chạm bản đồ hoặc bấm Chấm tâm ngắm đủ 3 đỉnh.');
      return;
    }
    boundaryRequestRef.current += 1;
    setCheckingBoundary(false);
    setBoundaryResult(null);
    setBoundaryError(null);
    setAreaModalVisible(true);
  };

  const handleBackToDrawing = () => {
    boundaryRequestRef.current += 1;
    setCheckingBoundary(false);
    setAreaModalVisible(false);
  };

  const handleConfirmArea = async (declaredAreaHa: number) => {
    const requestId = ++boundaryRequestRef.current;
    setBoundaryError(null);
    setCheckingBoundary(true);
    try {
      const result = await checkGardenBoundaryApi({
        gardenId: editingBoundaryGardenId,
        declaredAreaHa,
        polygonGeoJson: verticesToGeoJson(draftVertices),
      });
      if (requestId !== boundaryRequestRef.current) return;
      if (result.issues.length > 0 || result.areaMismatchFlagged) {
        setBoundaryResult(result);
      } else {
        openFormWithBoundary(declaredAreaHa);
      }
    } catch (err) {
      if (requestId !== boundaryRequestRef.current) return;
      setBoundaryError(
        `Chưa kiểm tra được ranh. ${extractApiErrorMessage(err, 'Kiểm tra mạng rồi bấm Xác nhận lại.')}`,
      );
    } finally {
      if (requestId === boundaryRequestRef.current) setCheckingBoundary(false);
    }
  };

  const openFormWithBoundary = (declaredAreaHa: number) => {
    const targetGardenId = editingBoundaryGardenId;
    setAreaModalVisible(false);
    applyBoundaryDraft(draftVertices, targetGardenId, declaredAreaHa);
    cameFromFormRef.current = false;
    setIsDrawing(false);
    router.push(
      (targetGardenId
        ? { pathname: '/garden/garden-form', params: { id: targetGardenId, fromMap: '1' } }
        : { pathname: '/garden/garden-form', params: { fromMap: '1' } }) as never,
    );
  };

  // Ranh chưa đổi thì giữ số khách đã khai, ranh mới thì gợi ý số vừa đo
  const suggestedAreaHa =
    pendingDeclaredAreaHa !== null && areVerticesEqual(draftVertices, pendingDraftVertices)
      ? pendingDeclaredAreaHa
      : draftAreaHa;

  const handleSelectGardenFromMap = useCallback(
    (gardenId: string) => {
      setSelectedGardenId(gardenId);
      const target = gardens.find((g) => g.id === gardenId);
      if (target) {
        mapRef.current?.fitVertices(target.vertices);
      }
    },
    [gardens],
  );

  const handlePressGardenCard = (garden: GardenRecord) => {
    setSelectedGardenId(garden.id);
    snapDrawer(false);
    mapRef.current?.fitVertices(garden.vertices);
  };

  const handleOpenGardenForm = (garden: GardenRecord) => {
    clearPendingDraftVertices();
    router.push({
      pathname: '/garden/garden-form',
      params: { id: garden.id },
    } as never);
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* Bản đồ vệ tinh toàn màn hình kiểu DJI SmartFarm / XAG One */}
      <DjiFieldMapCanvas
        ref={mapRef}
        gardens={gardens}
        selectedGardenId={selectedGardenId}
        editingGardenId={editingBoundaryGardenId}
        layerMode={layerMode}
        isDrawing={isDrawing}
        draftVertices={draftVertices}
        onSelectGarden={handleSelectGardenFromMap}
        onChangeDraftVertices={setDraftVertices}
      />

      <GardenAddressModal
        visible={addressModalVisible}
        locating={locatingAddress}
        onCancel={handleCancelAddressStep}
        onSubmit={(address) => void handleSubmitAddress(address)}
      />

      <GardenAreaModal
        visible={areaModalVisible}
        measuredAreaHa={draftAreaHa}
        suggestedAreaHa={suggestedAreaHa}
        checking={checkingBoundary}
        result={boundaryResult}
        error={boundaryError}
        onRedraw={handleBackToDrawing}
        onEditArea={() => setBoundaryResult(null)}
        onConfirm={(declaredAreaHa) => void handleConfirmArea(declaredAreaHa)}
        onContinue={openFormWithBoundary}
      />

      {/* TOP HUD: Khác nhau giữa Chế độ Quản lý & Chế độ Đo vẽ ranh ruộng */}
      {isDrawing ? (
        <View style={[styles.drawingTopHud, { paddingTop: insets.top + 8 }]}>
          <View style={styles.drawingTelemetryCard}>
            <View style={styles.drawingHeaderRow}>
              <View style={styles.liveSurveyBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveSurveyText}>
                  {editingBoundaryGardenId ? 'CHỈNH SỬA RANH RUỘNG' : 'ĐO VẼ RANH VỆ TINH'}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  void handleCancelDrawing();
                }}
                accessibilityRole="button"
                accessibilityLabel="Thoát chế độ vẽ ranh"
                style={({ pressed }) => [styles.cancelDrawBtn, pressed && styles.pressed]}
              >
                <Ionicons name="close" size={18} color="#F8FAFC" />
                <Text style={styles.cancelDrawText}>Hủy</Text>
              </Pressable>
            </View>

            <View style={styles.metricsGrid}>
              <View style={styles.metricCell}>
                <Text style={styles.metricValue}>
                  {draftAreaHa >= 0.01 ? draftAreaHa.toFixed(3) : '0.000'}
                  <Text style={styles.metricUnit}> ha</Text>
                </Text>
                <Text style={styles.metricLabel}>
                  Diện tích ({draftAreaM2.toLocaleString('vi-VN')} m²)
                </Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricCell}>
                <Text style={styles.metricValue}>
                  {draftPerimeterM}
                  <Text style={styles.metricUnit}> m</Text>
                </Text>
                <Text style={styles.metricLabel}>Chu vi ranh</Text>
              </View>
              <View style={styles.metricDivider} />
              <View style={styles.metricCell}>
                <Text style={styles.metricValue}>{draftVertices.length}</Text>
                <Text style={styles.metricLabel}>Điểm mốc</Text>
              </View>
            </View>
          </View>
        </View>
      ) : (
        <View style={[styles.topHudWrap, { paddingTop: insets.top + 10 }]}>
          <View style={styles.searchBar}>
            <Ionicons name="search-outline" size={18} color={UI.color.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Tìm tên ruộng hoặc xã, huyện, tỉnh..."
              placeholderTextColor="#6B7280"
              returnKeyType="search"
              value={searchQuery}
              onSubmitEditing={() => void handleSearchPlaceOnMap()}
              onChangeText={(txt) => {
                setSearchQuery(txt);
                if (!txt.trim()) {
                  setPlaceResults([]);
                }
              }}
            />
            {searchQuery.length > 0 ? (
              <>
                <Pressable
                  disabled={searchingPlace}
                  onPress={() => void handleSearchPlaceOnMap()}
                  accessibilityRole="button"
                  accessibilityLabel="Tìm địa điểm trên bản đồ"
                  style={styles.mapSearchActionBtn}
                >
                  {searchingPlace ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.mapSearchActionText}>Tìm bản đồ</Text>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => {
                    setSearchQuery('');
                    setPlaceResults([]);
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Xóa từ khóa tìm kiếm"
                >
                  <Ionicons name="close-circle" size={18} color="#6B7280" />
                </Pressable>
              </>
            ) : null}
          </View>

          {placeResults.length > 0 ? (
            <View style={styles.placeDropdown}>
              {placeResults.map((place) => (
                <Pressable
                  key={place.id}
                  onPress={() => handleSelectPlace(place)}
                  style={({ pressed }) => [styles.placeItem, pressed && styles.pressed]}
                >
                  <Ionicons name="location" size={16} color={AgriColors.primary} />
                  <View style={styles.placeItemTextWrap}>
                    <Text style={styles.placeItemTitle} numberOfLines={1}>
                      {place.title}
                    </Text>
                    {place.subtitle ? (
                      <Text style={styles.placeItemSub} numberOfLines={1}>
                        {place.subtitle}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.summaryStripRow}>
            <View style={styles.summaryPill}>
              <Ionicons name="layers-outline" size={14} color="#2DD4BF" />
              <Text style={styles.summaryPillText}>
                {gardens.length} thửa ruộng • {totalAreaHa.toFixed(2)} ha
              </Text>
            </View>

            <Pressable
              onPress={handleOpenAddressStep}
              accessibilityRole="button"
              accessibilityLabel="Vẽ ruộng mới trên bản đồ vệ tinh"
              style={({ pressed }) => [styles.primaryDrawFab, pressed && styles.pressed]}
            >
              <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryDrawFabText}>Vẽ ruộng mới</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* CỤM NÚT ĐIỀU KHIỂN BẢN ĐỒ NỔI BÊN PHẢI (Kiểu DJI / XAG) */}
      <View
        style={[
          styles.rightMapControls,
          { top: isDrawing ? insets.top + 138 : insets.top + 118 },
        ]}
      >
        <Pressable
          onPress={() =>
            setLayerMode((prev) => (prev === 'satellite' ? 'street' : 'satellite'))
          }
          accessibilityRole="button"
          accessibilityLabel="Chuyển đổi lớp bản đồ vệ tinh và bản đồ đường phố"
          style={({ pressed }) => [styles.mapToolBtn, pressed && styles.pressed]}
        >
          <Ionicons
            name={layerMode === 'satellite' ? 'earth' : 'map-outline'}
            size={20}
            color="#FFFFFF"
          />
          <Text style={styles.mapToolLabel}>
            {layerMode === 'satellite' ? 'Vệ tinh' : 'Đường'}
          </Text>
        </Pressable>

        <Pressable
          disabled={locatingGps}
          onPress={() => void handleLocateMe()}
          accessibilityRole="button"
          accessibilityLabel="Định vị vị trí GPS của tôi"
          style={({ pressed }) => [styles.mapToolBtn, pressed && styles.pressed]}
        >
          {locatingGps ? (
            <ActivityIndicator size="small" color="#2DD4BF" />
          ) : (
            <Ionicons name="locate" size={20} color="#2DD4BF" />
          )}
          <Text style={styles.mapToolLabel}>GPS</Text>
        </Pressable>

        {!isDrawing && gardens.length > 0 ? (
          <Pressable
            onPress={() => mapRef.current?.fitAllGardens()}
            accessibilityRole="button"
            accessibilityLabel="Thu phóng bao quát toàn bộ các thửa ruộng"
            style={({ pressed }) => [styles.mapToolBtn, pressed && styles.pressed]}
          >
            <Ionicons name="scan-outline" size={20} color="#FFFFFF" />
            <Text style={styles.mapToolLabel}> Toàn bộ</Text>
          </Pressable>
        ) : null}
      </View>

      {/* BOTTOM DOCK: Bàn điều khiển chấm đỉnh DJI/XAG (khi đang vẽ) HOẶC Ngăn kéo Danh sách thửa ruộng */}
      {isDrawing ? (
        <View style={styles.drawingBottomDock}>
          <Text style={styles.drawingHintText}>
            Giữ & kéo số đỉnh để chỉnh góc, chạm bản đồ hoặc bấm Chấm tâm ngắm để thêm điểm mới
          </Text>

          <View style={styles.drawingActionRow}>
            <Pressable
              disabled={draftVertices.length === 0}
              onPress={handleUndoVertex}
              accessibilityRole="button"
              accessibilityLabel="Hoàn tác điểm vừa chấm"
              style={({ pressed }) => [
                styles.dockSecondaryBtn,
                draftVertices.length === 0 && styles.dockBtnDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="arrow-undo-outline" size={18} color="#F8FAFC" />
              <Text style={styles.dockSecondaryText}>Lùi</Text>
            </Pressable>

            <Pressable
              disabled={draftVertices.length === 0}
              onPress={() => {
                void handleClearVertices();
              }}
              accessibilityRole="button"
              accessibilityLabel="Xóa hết toàn bộ đỉnh đang vẽ"
              style={({ pressed }) => [
                styles.dockSecondaryBtn,
                draftVertices.length === 0 && styles.dockBtnDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="trash-outline" size={18} color="#FCA5A5" />
              <Text style={[styles.dockSecondaryText, { color: '#FCA5A5' }]}>Xóa hết</Text>
            </Pressable>

            <Pressable
              onPress={() => mapRef.current?.dropVertexAtCrosshair()}
              accessibilityRole="button"
              accessibilityLabel="Chấm điểm mốc tại tâm ngắm"
              style={({ pressed }) => [styles.pinpointBtn, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={20} color="#042F2E" />
              <Text style={styles.pinpointBtnText}>Chấm tâm ngắm</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={handleFinishDrawing}
            accessibilityRole="button"
            accessibilityLabel="Xác nhận ranh ruộng và chuyển sang khai báo thông tin"
            style={({ pressed }) => [
              styles.confirmBoundaryBtn,
              draftVertices.length < 3 && styles.confirmBoundaryBtnMuted,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.confirmBoundaryText}>
              {draftVertices.length < 3
                ? `Cần chấm thêm ${3 - draftVertices.length} góc ruộng nữa`
                : editingBoundaryGardenId
                  ? `Áp dụng ranh mới (${formatAreaHaDisplay(draftAreaHa)})`
                  : `Tiếp tục khai báo ruộng (${formatAreaHaDisplay(draftAreaHa)})`}
            </Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : (
        <Animated.View
          style={[
            styles.bottomDrawer,
            { height: drawerHeightAnim },
          ]}
        >
          {/* Thanh kéo (drag handle) hỗ trợ giữ & kéo lên/xuống mượt mà */}
          <View
            {...drawerPanResponder.panHandlers}
            accessible
            accessibilityRole="adjustable"
            style={styles.drawerHandleTouch}
          >
            <View style={styles.drawerHandleBar} />
            <View style={styles.drawerTitleRow}>
              <View style={styles.drawerTitleTextWrap}>
                <Text style={styles.drawerTitle}>Danh sách thửa ruộng</Text>
              </View>
              <View style={styles.expandToggleChip}>
                <Ionicons
                  name={drawerExpanded ? 'chevron-down' : 'chevron-up'}
                  size={16}
                  color={AgriColors.primary}
                />
              </View>
            </View>
          </View>

          {/* Hàng chip lọc trạng thái Luồng 2 */}
          <View style={styles.filterChipsWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsContent}
            >
              {FILTER_TABS.map((tab) => {
                const active = statusFilter === tab.key;
                const count =
                  tab.key === 'ALL'
                    ? gardens.length
                    : gardens.filter((g) => g.status === tab.key).length;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setStatusFilter(tab.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`Lọc ruộng: ${tab.label}`}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {tab.label} ({count})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Danh sách thẻ thửa ruộng hoặc Trạng thái trống */}
          <ScrollView
            style={styles.drawerList}
            contentContainerStyle={styles.drawerListContent}
            showsVerticalScrollIndicator={false}
          >
            {filteredGardens.length === 0 ? (
              <View style={styles.emptyBox}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="leaf-outline" size={26} color={AgriColors.primary} />
                </View>
                <Text style={styles.emptyTitle}>
                  {gardens.length === 0
                    ? 'Chưa có thửa ruộng nào được khai báo'
                    : 'Không có thửa ruộng khớp bộ lọc'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {gardens.length === 0
                    ? 'Bấm "Vẽ ruộng mới" để khoanh ranh trên ảnh vệ tinh, hệ thống tự động đo diện tích (ha) và lưu tọa độ bay.'
                    : 'Hãy thử đổi từ khóa tìm kiếm hoặc chọn nhóm trạng thái khác.'}
                </Text>
                {gardens.length === 0 ? (
                  <Pressable
                    onPress={handleOpenAddressStep}
                    accessibilityRole="button"
                    accessibilityLabel="Bắt đầu vẽ ranh thửa ruộng đầu tiên"
                    style={({ pressed }) => [styles.emptyCtaBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="create-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.emptyCtaText}>Vẽ thửa ruộng đầu tiên</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              filteredGardens.map((g) => {
                const statusMeta = GARDEN_STATUS_META[g.status];
                const isSelected = g.id === selectedGardenId;
                const validInsidePhotos = g.photos.filter((p) => p.insidePolygon).length;

                return (
                  <Pressable
                    key={g.id}
                    onPress={() => handlePressGardenCard(g)}
                    style={({ pressed }) => [
                      styles.gardenCard,
                      isSelected && styles.gardenCardSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.gardenCardTopRow}>
                      <View style={styles.gardenTitleWrap}>
                        <Text style={styles.gardenName} numberOfLines={1}>
                          {g.name}
                        </Text>
                        <Text style={styles.gardenMetaText} numberOfLines={1}>
                          {CROP_GROUP_LABELS[g.cropGroup]}
                          {g.cropType ? ` • ${g.cropType}` : ''}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: statusMeta.bgColor },
                        ]}
                      >
                        <Text
                          style={[styles.statusBadgeText, { color: statusMeta.color }]}
                        >
                          {statusMeta.label}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.gardenStatsRow}>
                      <View style={styles.statChip}>
                        <Ionicons name="resize-outline" size={14} color={AgriColors.primary} />
                        <Text style={styles.statChipText}>
                          Đo ranh: {formatAreaHaDisplay(g.measuredAreaHa)}
                        </Text>
                      </View>

                      <View style={styles.statChip}>
                        <Ionicons
                          name="camera-outline"
                          size={14}
                          color={
                            validInsidePhotos >= MIN_GARDEN_PHOTOS
                              ? AgriColors.primary
                              : UI.color.warning
                          }
                        />
                        <Text style={styles.statChipText}>
                          {validInsidePhotos}/{MIN_GARDEN_PHOTOS} ảnh GPS
                        </Text>
                      </View>

                      {g.difficultTerrain ? (
                        <View style={[styles.statChip, styles.terrainWarningChip]}>
                          <Ionicons name="trending-up-outline" size={14} color="#B45309" />
                          <Text style={[styles.statChipText, { color: '#B45309' }]}>
                            Địa hình khó
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {g.areaMismatchFlagged ? (
                      <View style={styles.mismatchBanner}>
                        <Ionicons name="warning-outline" size={15} color="#B45309" />
                        <Text style={styles.mismatchText}>
                          Khai {g.declaredAreaHa} ha, lệch {Math.round(g.areaMismatchRatio * 100)}%
                          so với số đo từ ranh
                        </Text>
                      </View>
                    ) : null}

                    {g.status === 'REJECTED' && g.rejectionReason ? (
                      <View style={styles.rejectBanner}>
                        <Ionicons name="alert-circle-outline" size={15} color="#B91C1C" />
                        <Text style={styles.rejectText} numberOfLines={2}>
                          Lý do từ chối: {g.rejectionReason}
                        </Text>
                      </View>
                    ) : null}

                    {g.terrainNotice ? (
                      <View style={styles.mismatchBanner}>
                        <Ionicons name="information-circle-outline" size={15} color="#B45309" />
                        <Text style={styles.mismatchText}>{g.terrainNotice}</Text>
                      </View>
                    ) : null}

                    <View style={styles.cardFooterRow}>
                      <View style={styles.locationRow}>
                        <Ionicons name="location-outline" size={14} color="#64748B" />
                        <Text style={styles.locationText} numberOfLines={1}>
                          {[g.addressText, g.province].filter(Boolean).join(', ') ||
                            `${g.centroidLat.toFixed(4)}, ${g.centroidLng.toFixed(4)}`}
                        </Text>
                      </View>

                      <Pressable
                        onPress={() => handleOpenGardenForm(g)}
                        accessibilityRole="button"
                        accessibilityLabel={`Chi tiết và chỉnh sửa ${g.name}`}
                        style={({ pressed }) => [
                          styles.cardDetailBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.cardDetailBtnText}>
                          {g.status === 'DRAFT' || g.status === 'REJECTED'
                            ? 'Bổ sung & Gửi duyệt'
                            : 'Chi tiết'}
                        </Text>
                        <Ionicons
                          name="chevron-forward"
                          size={14}
                          color={AgriColors.primary}
                        />
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B1726',
  },
  topHudWrap: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    gap: 8,
    zIndex: 20,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    paddingVertical: 8,
  },
  mapSearchActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: AgriColors.primary,
  },
  mapSearchActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  placeDropdown: {
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.98)',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  placeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  placeItemTextWrap: {
    flex: 1,
    gap: 1,
  },
  placeItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  placeItemSub: {
    fontSize: 11,
    color: '#64748B',
  },
  summaryStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.45)',
  },
  summaryPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  primaryDrawFab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: AgriColors.primary,
    borderWidth: 1,
    borderColor: '#2DD4BF',
    shadowColor: '#042F2E',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  primaryDrawFabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  rightMapControls: {
    position: 'absolute',
    right: 14,
    gap: 10,
    zIndex: 20,
  },
  mapToolBtn: {
    width: 54,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 2,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  mapToolLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  /* TOP TELEMETRY HUD TRONG CHẾ ĐỘ VẼ RANH DJI/XAG */
  drawingTopHud: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    zIndex: 25,
  },
  drawingTelemetryCard: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1,
    borderColor: '#2DD4BF',
    gap: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.32,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  drawingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  liveSurveyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2DD4BF',
  },
  liveSurveyText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#2DD4BF',
    letterSpacing: 0.5,
  },
  cancelDrawBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  cancelDrawText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  metricsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(148, 163, 184, 0.25)',
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  metricUnit: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2DD4BF',
  },
  metricLabel: {
    fontSize: 11,
    color: '#94A3B8',
  },
  /* BOTTOM DOCK ĐO VẼ RANH DJI/XAG */
  drawingBottomDock: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    borderRadius: 18,
    padding: 14,
    gap: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.45)',
    zIndex: 25,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  drawingHintText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#CBD5E1',
    textAlign: 'center',
  },
  drawingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dockSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  dockBtnDisabled: {
    opacity: 0.4,
  },
  dockSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  pinpointBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#2DD4BF',
  },
  pinpointBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#042F2E',
  },
  confirmBoundaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    paddingHorizontal: 16,
  },
  confirmBoundaryBtnMuted: {
    backgroundColor: '#334155',
  },
  confirmBoundaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* NGĂN KÉO DANH SÁCH THỬA RUỘNG (BOTTOM DRAWER) */
  bottomDrawer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    shadowColor: '#0F172A',
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
    zIndex: 20,
  },
  bottomDrawerCompact: {
    maxHeight: '42%',
  },
  bottomDrawerExpanded: {
    height: '74%',
  },
  drawerHandleTouch: {
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 16,
  },
  drawerHandleBar: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    marginBottom: 8,
  },
  drawerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  drawerTitleTextWrap: {
    flex: 1,
  },
  drawerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  drawerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  expandToggleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  expandToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  filterChipsWrap: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 8,
  },
  filterChipsContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: AgriColors.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  drawerList: {
    flex: 1,
  },
  drawerListContent: {
    padding: 14,
    gap: 10,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: '#64748B',
    textAlign: 'center',
  },
  emptyCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    marginTop: 4,
  },
  emptyCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  gardenCard: {
    borderRadius: 16,
    padding: 13,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  gardenCardSelected: {
    backgroundColor: '#F0FDFA',
    borderColor: '#0F766E',
  },
  gardenCardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  gardenTitleWrap: {
    flex: 1,
    gap: 2,
  },
  gardenName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  gardenMetaText: {
    fontSize: 12,
    color: '#475569',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  gardenStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  terrainWarningChip: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  statChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
  mismatchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#FEF3C7',
  },
  mismatchText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
  },
  rejectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#FEE2E2',
  },
  rejectText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#991B1B',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  locationRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    flex: 1,
    fontSize: 12,
    color: '#64748B',
  },
  cardDetailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  cardDetailBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  pressed: {
    opacity: 0.78,
  },
});
