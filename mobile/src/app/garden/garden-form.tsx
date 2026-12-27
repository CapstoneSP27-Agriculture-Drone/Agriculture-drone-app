import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import Toast from 'react-native-toast-message';

import { extractApiErrorMessage } from '../../api/partner';
import { fetchMyUser } from '../../api/user';
import { ImagePreviewModal } from '../../components/ImagePreviewModal';
import { AgriColors } from '../../constants/theme';
import { useGardenStore } from '../../features/garden/gardenStore';
import {
  calculateCentroid,
  calculatePolygonAreaHa,
  calculatePolygonPerimeterM,
  evaluateAreaMismatch,
  formatAreaHaDisplay,
  isPointInsideOrNearPolygon,
} from '../../features/garden/geoUtils';
import {
  CROP_GROUP_LABELS,
  GARDEN_STATUS_META,
  MIN_GARDEN_PHOTOS,
  type CropGroup,
  type GardenPhotoItem,
  type LatLngPoint,
} from '../../features/garden/types';
import { pickAndUploadKycDocument } from '../../features/partner/imagePickerUpload';
import { resolveKycPreviewUri, saveKycPreviewUri } from '../../features/partner/kycPreviewCache';
import { UI } from '../../ui/tokens';

const CROP_GROUP_OPTIONS: CropGroup[] = [
  'RICE',
  'FRUIT_TREE',
  'INDUSTRIAL_CROP',
  'VEGETABLE',
  'OTHER',
];

export default function GardenFormScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; fromMap?: string }>();
  const gardenId = typeof params.id === 'string' && params.id.length > 0 ? params.id : undefined;

  const gardens = useGardenStore((s) => s.gardens);
  const pendingDraftVertices = useGardenStore((s) => s.pendingDraftVertices);
  const setPendingDraftVertices = useGardenStore((s) => s.setPendingDraftVertices);
  const upsertGarden = useGardenStore((s) => s.upsertGarden);
  const deleteGarden = useGardenStore((s) => s.deleteGarden);

  const existing = useMemo(
    () => (gardenId ? gardens.find((g) => g.id === gardenId) : undefined),
    [gardenId, gardens],
  );

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    retry: false,
  });

  const [name, setName] = useState(existing?.name ?? '');
  const [cropGroup, setCropGroup] = useState<CropGroup>(existing?.cropGroup ?? 'RICE');
  const [cropType, setCropType] = useState(existing?.cropType ?? '');
  const [declaredAreaStr, setDeclaredAreaStr] = useState(
    existing ? String(existing.declaredAreaHa) : '',
  );
  const [difficultTerrain, setDifficultTerrain] = useState(existing?.difficultTerrain ?? false);
  const [province, setProvince] = useState(existing?.province ?? '');
  const [addressText, setAddressText] = useState(existing?.addressText ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [vertices, setVertices] = useState<LatLngPoint[]>(() => {
    if (pendingDraftVertices.length >= 3) {
      return pendingDraftVertices;
    }
    return existing?.vertices ?? [];
  });
  const [photos, setPhotos] = useState<GardenPhotoItem[]>(existing?.photos ?? []);

  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'draft' | 'submit' | null>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Cập nhật đỉnh ranh mới nếu người dùng vừa chỉnh lại ranh từ Tab Ruộng quay sang
  useEffect(() => {
    if (pendingDraftVertices.length >= 3) {
      setVertices(pendingDraftVertices);
    }
  }, [pendingDraftVertices]);

  const measuredAreaHa = useMemo(() => calculatePolygonAreaHa(vertices), [vertices]);
  const perimeterM = useMemo(() => calculatePolygonPerimeterM(vertices), [vertices]);
  const centroid = useMemo(() => calculateCentroid(vertices), [vertices]);

  const declaredNum = Number(declaredAreaStr.replace(',', '.'));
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

  const insidePhotosCount = useMemo(
    () => photos.filter((p) => p.insidePolygon).length,
    [photos],
  );

  const handleRedrawOnMap = () => {
    setPendingDraftVertices(vertices, existing?.id ?? null);
    router.navigate('/(tabs)/map' as never);
  };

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
      Toast.show({
        type: 'info',
        text1: 'Chưa có ranh ruộng',
        text2: 'Vui lòng vẽ ranh ruộng trên bản đồ vệ tinh trước khi chụp ảnh đối chiếu GPS.',
      });
      return;
    }

    try {
      setCapturingPhoto(true);
      const locPerm = await Location.requestForegroundPermissionsAsync();
      if (locPerm.status !== 'granted') {
        Toast.show({
          type: 'error',
          text1: 'Cần bật GPS khi chụp ảnh',
          text2: 'Hệ thống cần lưu tọa độ GPS lúc chụp để đối chiếu ảnh nằm trong ranh ruộng.',
        });
        return;
      }

      const uploaded = await pickAndUploadKycDocument('camera');
      if (!uploaded) {
        return;
      }

      let photoLat: number | null = null;
      let photoLng: number | null = null;
      try {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        photoLat = Number(pos.coords.latitude.toFixed(6));
        photoLng = Number(pos.coords.longitude.toFixed(6));
      } catch {
        Toast.show({
          type: 'error',
          text1: 'Không đọc được tín hiệu GPS',
          text2: 'Hãy bật định vị độ chính xác cao trên điện thoại rồi chụp lại.',
        });
        return;
      }

      void saveKycPreviewUri(uploaded.remoteValue, uploaded.localUri);
      const inside = isPointInsideOrNearPolygon(photoLat, photoLng, vertices);

      const nextItem: GardenPhotoItem = {
        id: `photo-${Date.now()}`,
        storageKey: uploaded.remoteValue,
        uri: uploaded.localUri,
        lat: photoLat,
        lng: photoLng,
        takenAt: new Date().toISOString(),
        insidePolygon: inside,
        persisted: false,
      };

      setPhotos((prev) => [...prev, nextItem]);

      if (!inside) {
        Toast.show({
          type: 'info',
          text1: 'Ảnh nằm ngoài ranh ruộng đã vẽ',
          text2: 'Hãy đứng trong thửa ruộng khi chụp để ảnh được tính vào điều kiện gửi duyệt.',
        });
      } else {
        Toast.show({
          type: 'success',
          text1: 'Đã tải ảnh thực địa hợp lệ lên hệ thống',
          text2: `Tọa độ GPS (${photoLat.toFixed(4)}, ${photoLng.toFixed(4)}) nằm trong ranh ruộng.`,
        });
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Không thể chụp / tải ảnh thực địa',
        text2: extractApiErrorMessage(err, 'Vui lòng kiểm tra Camera và kết nối máy chủ.'),
      });
    } finally {
      setCapturingPhoto(false);
    }
  };

  const handleRemovePhoto = (photoId: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const validateBasicFields = (): boolean => {
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) {
      errs.name = 'Vui lòng nhập tên thửa ruộng / mảnh vườn (tối thiểu 2 ký tự).';
    }
    if (cropType.trim().length < 2) {
      errs.cropType = 'Vui lòng nhập loại cây trồng cụ thể (ví dụ: Lúa ST25, Sầu riêng...).';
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

  const handleSave = async (submitForReview: boolean) => {
    if (!validateBasicFields()) {
      Toast.show({
        type: 'error',
        text1: 'Thông tin chưa đầy đủ',
        text2: 'Vui lòng kiểm tra các mục báo đỏ trên biểu mẫu.',
      });
      return;
    }

    if (submitForReview) {
      if (meQuery.data && meQuery.data.kycStatus !== 'APPROVED') {
        Toast.show({
          type: 'info',
          text1: 'Cần xác minh danh tính (KYC) trước khi gửi duyệt',
          text2: 'Bạn có thể Lưu bản nháp ngay bây giờ và hoàn tất KYC tại mục Hồ sơ.',
        });
        return;
      }

      if (insidePhotosCount < MIN_GARDEN_PHOTOS) {
        Toast.show({
          type: 'error',
          text1: `Chưa đủ ${MIN_GARDEN_PHOTOS} ảnh thực địa trong ranh`,
          text2: `Hiện có ${insidePhotosCount}/${MIN_GARDEN_PHOTOS} ảnh chụp bằng Camera có GPS nằm trong ranh ruộng.`,
        });
        return;
      }
    }

    try {
      setSubmittingMode(submitForReview ? 'submit' : 'draft');
      await upsertGarden({
        id: existing?.id,
        name,
        cropGroup,
        cropType,
        declaredAreaHa: declaredNum,
        difficultTerrain,
        province,
        addressText,
        note,
        vertices,
        photos,
        submitForReview,
      });

      Toast.show({
        type: 'success',
        text1: submitForReview ? 'Đã gửi hồ sơ ruộng chờ duyệt' : 'Đã lưu bản nháp thửa ruộng',
        text2: submitForReview
          ? 'Quản lý sẽ đối chiếu ảnh vệ tinh với ảnh chụp thực địa để duyệt online.'
          : 'Bạn có thể ra đồng chụp bổ sung ảnh GPS và gửi duyệt bất cứ lúc nào.',
      });
      router.navigate('/(tabs)/map' as never);
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: submitForReview ? 'Không thể gửi duyệt hồ sơ ruộng' : 'Lưu thửa ruộng thất bại',
        text2: extractApiErrorMessage(err),
      });
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleDelete = () => {
    if (!existing) return;
    const runDelete = async () => {
      try {
        await deleteGarden(existing.id);
        Toast.show({
          type: 'success',
          text1: 'Đã xóa thửa ruộng',
        });
        router.navigate('/(tabs)/map' as never);
      } catch (err) {
        Toast.show({
          type: 'error',
          text1: 'Không thể xóa thửa ruộng',
          text2: extractApiErrorMessage(err),
        });
      }
    };

    if (Platform.OS === 'web') {
      void runDelete();
      return;
    }

    Alert.alert(
      'Xóa thửa ruộng?',
      `Bạn có chắc muốn xóa "${existing.name}" khỏi danh sách ruộng của mình không?`,
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Xóa', style: 'destructive', onPress: () => void runDelete() },
      ],
    );
  };

  const statusMeta = existing ? GARDEN_STATUS_META[existing.status] : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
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
              onPress={handleDelete}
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
                {existing.status === 'APPROVED' ? (
                  <Text style={styles.statusHeaderNote}>
                    Lưu ý: Nếu chỉnh sửa lại ranh giới, ruộng sẽ chuyển về Chờ duyệt lại.
                  </Text>
                ) : null}
              </View>
              {existing.status === 'REJECTED' && existing.rejectionReason ? (
                <Text style={styles.rejectReasonBody}>
                  Lý do cần chỉnh sửa: {existing.rejectionReason}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* NHÓM 1: DỮ LIỆU ĐO RANH VỆ TINH */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>1. Ranh giới đo trên bản đồ vệ tinh</Text>
              <Pressable
                onPress={handleRedrawOnMap}
                accessibilityRole="button"
                accessibilityLabel="Chỉnh sửa ranh ruộng trên bản đồ vệ tinh"
                style={({ pressed }) => [styles.redrawBtn, pressed && styles.pressed]}
              >
                <Ionicons name="map-outline" size={15} color={AgriColors.primary} />
                <Text style={styles.redrawBtnText}>
                  {vertices.length >= 3 ? 'Vẽ lại ranh' : 'Mở bản đồ vẽ'}
                </Text>
              </Pressable>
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
          <View style={styles.card}>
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

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Nhóm cây trồng (tính đơn giá phun/ha) *</Text>
              <View style={styles.cropGroupWrap}>
                {CROP_GROUP_OPTIONS.map((cg) => {
                  const selected = cropGroup === cg;
                  return (
                    <Pressable
                      key={cg}
                      onPress={() => setCropGroup(cg)}
                      accessibilityRole="button"
                      accessibilityLabel={CROP_GROUP_LABELS[cg]}
                      style={[
                        styles.cropGroupChip,
                        selected && styles.cropGroupChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.cropGroupChipText,
                          selected && styles.cropGroupChipTextSelected,
                        ]}
                      >
                        {CROP_GROUP_LABELS[cg]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Loại / Giống cây cụ thể *</Text>
              <TextInput
                style={styles.input}
                placeholder="Ví dụ: Lúa ST25, Sầu riêng Ri6, Xoài cát..."
                placeholderTextColor="#9CA3AF"
                value={cropType}
                onChangeText={setCropType}
              />
              {fieldErrors.cropType ? (
                <Text style={styles.errorText}>{fieldErrors.cropType}</Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelWithActionRow}>
                <Text style={styles.fieldLabel}>Diện tích khai báo (ha) *</Text>
                {measuredAreaHa > 0 ? (
                  <Pressable
                    onPress={() => setDeclaredAreaStr(String(measuredAreaHa))}
                    hitSlop={8}
                  >
                    <Text style={styles.fillMeasuredLink}>
                      Lấy theo số đo ranh ({measuredAreaHa.toFixed(3)} ha)
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Nhập diện tích canh tác theo sổ / thực tế (ha)"
                placeholderTextColor="#9CA3AF"
                keyboardType="decimal-pad"
                value={declaredAreaStr}
                onChangeText={setDeclaredAreaStr}
              />
              {fieldErrors.declaredArea ? (
                <Text style={styles.errorText}>{fieldErrors.declaredArea}</Text>
              ) : null}

              {mismatch.flagged ? (
                <View style={styles.mismatchWarningBox}>
                  <Ionicons name="warning-outline" size={18} color="#B45309" />
                  <Text style={styles.mismatchWarningText}>
                    Diện tích đo từ ranh vệ tinh ({measuredAreaHa.toFixed(3)} ha) đang lệch{' '}
                    {Math.round(mismatch.ratio * 100)}% so với diện tích khai báo (vượt ngưỡng 20%).
                    Bạn vẫn gửi được nhưng hồ sơ sẽ gắn cờ để Quản lý kiểm tra lại ranh.
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.terrainSwitchBox}>
              <View style={styles.terrainTextWrap}>
                <Text style={styles.terrainTitle}>Địa hình khó bay</Text>
                <Text style={styles.terrainDesc}>
                  Bật nếu ruộng nằm trên đồi dốc, xen nhiều cây cổ thụ cao hoặc có đường dây điện cắt ngang ranh bay.
                </Text>
              </View>
              <Switch
                value={difficultTerrain}
                onValueChange={setDifficultTerrain}
                trackColor={{ false: '#CBD5E1', true: '#2DD4BF' }}
                thumbColor={difficultTerrain ? '#0F766E' : '#F8FAFC'}
              />
            </View>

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

          {/* NHÓM 3: CHỤP ẢNH THỰC ĐỊA BẰNG CAMERA APP + ĐỐI CHIẾU GPS TRONG RANH */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionTitle}>
                3. Ảnh chụp thực địa ({insidePhotosCount}/{MIN_GARDEN_PHOTOS} hợp lệ)
              </Text>
            </View>
            <Text style={styles.photoRuleHint}>
              Bắt buộc chụp tối thiểu {MIN_GARDEN_PHOTOS} ảnh trực tiếp bằng Camera của ứng dụng khi đang đứng tại ruộng (hệ thống tự gắn GPS và kiểm tra ảnh nằm trong ranh).
            </Text>

            <Pressable
              disabled={capturingPhoto}
              onPress={() => void handleCaptureFieldPhoto()}
              accessibilityRole="button"
              accessibilityLabel="Chụp ảnh thực địa thửa ruộng bằng Camera kèm GPS"
              style={({ pressed }) => [styles.cameraCaptureBtn, pressed && styles.pressed]}
            >
              {capturingPhoto ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="camera" size={20} color="#FFFFFF" />
              )}
              <Text style={styles.cameraCaptureText}>
                {capturingPhoto ? 'Đang lấy tọa độ GPS & lưu ảnh...' : 'Mở Camera chụp thực địa + GPS'}
              </Text>
            </Pressable>

            {photos.length > 0 ? (
              <View style={styles.photoList}>
                {photos.map((photo, index) => (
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
                        <View
                          style={[
                            styles.gpsCheckBadge,
                            photo.insidePolygon ? styles.gpsInsideBadge : styles.gpsOutsideBadge,
                          ]}
                        >
                          <Ionicons
                            name={photo.insidePolygon ? 'checkmark-circle' : 'close-circle'}
                            size={13}
                            color={photo.insidePolygon ? '#0F766E' : '#B91C1C'}
                          />
                          <Text
                            style={[
                              styles.gpsCheckText,
                              { color: photo.insidePolygon ? '#0F766E' : '#B91C1C' },
                            ]}
                          >
                            {photo.insidePolygon ? 'Trong ranh ruộng' : 'Ngoài ranh ruộng'}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.photoCoordText}>
                        GPS:{' '}
                        {photo.lat != null && photo.lng != null
                          ? `${photo.lat.toFixed(5)}, ${photo.lng.toFixed(5)}`
                          : 'Không có tọa độ'}
                      </Text>
                      <Text style={styles.photoTimeText}>
                        Chụp lúc: {new Date(photo.takenAt).toLocaleString('vi-VN')}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => handleRemovePhoto(photo.id)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Xóa ảnh thực địa ${index + 1}`}
                      style={styles.removePhotoBtn}
                    >
                      <Ionicons name="close-circle" size={22} color="#94A3B8" />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {/* CỤM NÚT LƯU NHÁP & GỬI DUYỆT ONLINE */}
          <View style={styles.bottomActionsRow}>
            <Pressable
              disabled={submittingMode !== null}
              onPress={() => void handleSave(false)}
              accessibilityRole="button"
              accessibilityLabel="Lưu bản nháp thửa ruộng"
              style={({ pressed }) => [styles.draftBtn, pressed && styles.pressed]}
            >
              {submittingMode === 'draft' ? (
                <ActivityIndicator size="small" color={AgriColors.primary} />
              ) : (
                <Ionicons name="bookmark-outline" size={18} color={AgriColors.primary} />
              )}
              <Text style={styles.draftBtnText}>Lưu nháp</Text>
            </Pressable>

            <Pressable
              disabled={submittingMode !== null}
              onPress={() => void handleSave(true)}
              accessibilityRole="button"
              accessibilityLabel="Gửi hồ sơ ruộng chờ duyệt online"
              style={({ pressed }) => [styles.submitReviewBtn, pressed && styles.pressed]}
            >
              {submittingMode === 'submit' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.submitReviewText}>Gửi duyệt online</Text>
            </Pressable>
          </View>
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
  statusHeaderNote: {
    fontSize: 12,
    color: '#0F766E',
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
  fillMeasuredLink: {
    fontSize: 12,
    fontWeight: '700',
    color: AgriColors.primary,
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
