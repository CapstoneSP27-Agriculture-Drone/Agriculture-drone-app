/**
 * CustomerConfirmRequestScreen — Native
 * Port: div→View, button→TouchableOpacity, input→TextInput,
 *       <input type="file"> → expo-image-picker,
 *       MapView (Leaflet) → react-native-maps với marker vị trí sự cố.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, TextInput, StyleSheet,
  ScrollView, ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform,
} from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { OsmMapView, OsmMapViewHandle } from "../../components/OsmMapView";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { useCatalog } from "../../stores/CatalogContext";
import { formatVND } from "../../domain/money";
import { customerRouteFor } from "../../domain/order-route";
import { isTerminal } from "../../domain/status";
import { confirmOrder, createOrder, Order } from "../../api/orders";
import { uploadPhoto } from "../../api/uploads";
import { ApiError } from "../../api/client";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";
import { SERVICES, DEFAULT_CALL_OUT_FEE } from "../../constants/data";

import { ImagePreviewModal } from "../../components/OrderPhotoGallery";

const MAX_PHOTOS = 6;
const customerPalette = AuthPalettes.customer;
const FALLBACK_COORDINATE = { latitude: 10.87, longitude: 106.803 };
const DEFAULT_ADDRESS = "Cổng KTX khu B, Làng Đại học, TP. Thủ Đức";

type PhotoItem = {
  id: string;
  uri: string;
  base64?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  uploaded: boolean;
  url?: string;
};

export default function ConfirmScreen() {
  const layout = useResponsiveLayout();
  const { serviceId, address, lat, lng, gpsAccuracy } = useLocalSearchParams<{
    serviceId: string; address: string; lat: string; lng: string; gpsAccuracy: string;
  }>();
  const {
    currentOrder,
    setCurrentOrder,
    isCheckingActiveOrder,
    refreshCustomerOrder,
  } = useAuth();
  const mapRef = useRef<OsmMapViewHandle | null>(null);
  const parsedLatitude = Number.parseFloat(String(lat ?? ""));
  const parsedLongitude = Number.parseFloat(String(lng ?? ""));
  const mapCoordinate = {
    latitude: Number.isFinite(parsedLatitude) ? parsedLatitude : FALLBACK_COORDINATE.latitude,
    longitude: Number.isFinite(parsedLongitude) ? parsedLongitude : FALLBACK_COORDINATE.longitude,
  };
  const mapRegion = {
    ...mapCoordinate,
    latitudeDelta: 0.012,
    longitudeDelta: 0.012,
  };
  const { services, pricing } = useCatalog();
  const availableServices = services.length > 0 ? services : SERVICES;
  const service = availableServices.find((s) => s.id === serviceId) ?? availableServices[0];
  const addable = availableServices.filter((s) => s.id !== service?.id);
  const callOutFee = pricing?.callOutFee ?? DEFAULT_CALL_OUT_FEE;

  const [addressText, setAddressText] = useState(address || DEFAULT_ADDRESS);
  const [note, setNote] = useState("");
  const [extra, setExtra] = useState<string[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [previewPhotoIdx, setPreviewPhotoIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetFormState = useCallback((nextAddress?: string) => {
    setAddressText(nextAddress || DEFAULT_ADDRESS);
    setNote("");
    setExtra([]);
    setPhotos([]);
    setPreviewPhotoIdx(null);
    setSubmitting(false);
  }, []);

  // Mỗi lần người dùng bước vào màn hình Đặt đơn (hoặc đổi serviceId/tọa độ từ Trang chủ),
  // làm sạch 100% dữ liệu form cũ vì Tabs của Expo Router giữ màn hình mounted trong bộ nhớ.
  useFocusEffect(
    useCallback(() => {
      resetFormState(address);
      mapRef.current?.animateToRegion(
        {
          latitude: mapCoordinate.latitude,
          longitude: mapCoordinate.longitude,
          latitudeDelta: 0.012,
          longitudeDelta: 0.012,
        },
        350
      );
    }, [address, serviceId, mapCoordinate.latitude, mapCoordinate.longitude, resetFormState])
  );

  // Nếu service chính thay đổi, đảm bảo nó không nằm trùng trong mảng dịch vụ phụ (extra)
  useEffect(() => {
    if (!service?.id) return;
    setExtra((prev) => prev.filter((id) => id !== service.id));
  }, [service?.id]);

  const toggleExtra = (id: string) =>
    setExtra((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));

  const centerMap = () => {
    mapRef.current?.animateToRegion(mapRegion, 450);
  };

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      const camStatus = await ImagePicker.requestCameraPermissionsAsync();
      if (camStatus.status !== "granted") {
        Toast.show({ type: "error", text1: "Cần quyền truy cập camera/ảnh" });
        return;
      }
    }
    Alert.alert("Chọn ảnh", "Bạn muốn dùng ảnh từ đâu?", [
      {
        text: "Chụp ảnh", onPress: async () => {
          const camPerm = await ImagePicker.requestCameraPermissionsAsync();
          if (!camPerm.granted) {
            Toast.show({ type: "error", text1: "Cần cấp quyền máy ảnh để chụp ảnh hiện trường" });
            return;
          }
          const r = await ImagePicker.launchCameraAsync({
            quality: 0.6,
            base64: true,
            aspect: [4, 3],
          });
          if (!r.canceled && r.assets[0] && photos.length < MAX_PHOTOS) {
            const asset = r.assets[0];
            setPhotos((p) => [
              ...p,
              {
                id: `${Date.now()}`,
                uri: asset.uri,
                base64: asset.base64 ?? null,
                mimeType: asset.mimeType ?? "image/jpeg",
                fileName: asset.fileName ?? `photo_${Date.now()}.jpg`,
                uploaded: false,
              },
            ]);
          }
        },
      },
      {
        text: "Chọn từ thư viện", onPress: async () => {
          const r = await ImagePicker.launchImageLibraryAsync({
            quality: 0.6,
            base64: true,
            allowsMultipleSelection: true,
            mediaTypes: ["images"],
          });
          if (!r.canceled) {
            const next = r.assets.slice(0, MAX_PHOTOS - photos.length).map((a, idx) => ({
              id: `${Date.now()}-${idx}-${a.uri}`,
              uri: a.uri,
              base64: a.base64 ?? null,
              mimeType: a.mimeType ?? "image/jpeg",
              fileName: a.fileName ?? `photo_${Date.now()}_${idx}.jpg`,
              uploaded: false,
            }));
            setPhotos((p) => [...p, ...next]);
          }
        },
      },
      { text: "Hủy", style: "cancel" },
    ]);
  };

  const redirectToExistingActiveOrder = useCallback((existingOrder: Order, customMsg?: string) => {
    Toast.show({
      type: "info",
      text1: "Bạn đang có một cuốc cứu hộ chưa hoàn tất",
      text2: customMsg ?? `Đang chuyển tới đơn #${existingOrder.orderCode} (${existingOrder.serviceName})...`,
    });
    const target = customerRouteFor(existingOrder.status);
    router.replace(target ?? "/(customer)");
  }, []);

  const handleConfirm = async () => {
    if (!service || submitting) return;
    setSubmitting(true);
    try {
      // Lớp 2 (Pre-flight Guard): Kiểm tra kỹ currentOrder (và đợi API kiểm tra xong nếu đang cold-start)
      // ngay trước khi gửi request POST tạo đơn mới.
      let activeToBlock: Order | null =
        currentOrder && !isTerminal(currentOrder.status) ? currentOrder : null;
      if (!activeToBlock && isCheckingActiveOrder) {
        const synced = await refreshCustomerOrder();
        if (synced && !isTerminal(synced.status)) {
          activeToBlock = synced;
        }
      }
      if (activeToBlock) {
        redirectToExistingActiveOrder(activeToBlock);
        return;
      }

      // Upload tất cả ảnh đính kèm lên server để lấy URL công khai thật trước khi tạo đơn
      const uploadedUrls: string[] = [];
      for (const p of photos) {
        if (p.url) {
          uploadedUrls.push(p.url);
          continue;
        }
        const rawExt = (p.mimeType?.split("/")[1] ?? p.uri.split(".").pop() ?? "jpg")
          .toLowerCase()
          .replace("jpeg", "jpg");
        const safeExt = ["jpg", "png", "webp", "heic"].includes(rawExt) ? rawExt : "jpg";
        const url = await uploadPhoto({
          uri: p.uri,
          name: p.fileName ?? `photo_${Date.now()}.${safeExt}`,
          type: p.mimeType ?? (safeExt === "jpg" ? "image/jpeg" : `image/${safeExt}`),
          base64: p.base64 ?? null,
        });
        uploadedUrls.push(url);
      }
      const created = await createOrder({
        serviceId: service.id,
        extraServiceIds: extra,
        addressText: addressText.trim(),
        lat: mapCoordinate.latitude,
        lng: mapCoordinate.longitude,
        note,
        photoUrls: uploadedUrls,
      });
      // BR01: khách xác nhận phí gọi thợ thì đơn mới được điều phối tới thợ.
      const order = await confirmOrder(created.id);
      // Xóa trắng toàn bộ state của form ngay khi tạo đơn thành công
      resetFormState(address);
      setCurrentOrder(order);
      router.replace("/(customer)/searching");
    } catch (e) {
      // Lớp 3 (Server 409 Conflict Guard): Nếu Backend phát hiện khách đã có đơn đang chạy
      // (ví dụ đặt từ thiết bị khác hoặc vừa hết hạn cache), lập tức tải lại đơn đang chạy và điều hướng về đó.
      if (
        e instanceof ApiError &&
        (e.status === 409 || e.code === "ACTIVE_ORDER_EXISTS")
      ) {
        const synced = await refreshCustomerOrder();
        if (synced && !isTerminal(synced.status)) {
          redirectToExistingActiveOrder(synced, e.message);
          return;
        }
      }
      const msg = e instanceof ApiError ? e.message : "Không gửi được yêu cầu hoặc ảnh đính kèm.";
      Toast.show({ type: "error", text1: "Lỗi", text2: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.topBar}>
        <TouchableOpacity
          style={s.backButton}
          onPress={() => router.replace('/(customer)')}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Quay về trang chủ"
        >
          <Ionicons name="arrow-back" size={22} color="#212121" />
        </TouchableOpacity>
        <Text style={s.topTitle}>Cứu hộ khẩn cấp</Text>
        <View style={s.topSpacer} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[s.scroll, layout.contentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} nestedScrollEnabled>
        {/* Bản đồ vị trí sự cố */}
        <View style={[s.mapPlaceholder, { height: layout.mapHeight }]}>
          <OsmMapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={mapRegion}
            zoomEnabled
            scrollEnabled
            markers={[
              {
                id: 'incident',
                latitude: mapCoordinate.latitude,
                longitude: mapCoordinate.longitude,
                title: 'Vị trí sự cố',
                color: customerPalette.accent,
              },
            ]}
          />
          <View pointerEvents="none" style={s.addrPill}>
            <Ionicons name="location" size={14} color={customerPalette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.mapAddr} numberOfLines={1}>{addressText || "Chưa có địa chỉ"}</Text>
              {Number.parseFloat(String(gpsAccuracy ?? 0)) > 0 && <Text style={s.mapAcc}>±{Math.round(Number.parseFloat(String(gpsAccuracy)))}m GPS</Text>}
            </View>
          </View>
          <TouchableOpacity accessibilityLabel="Về vị trí hiện tại của tôi" style={s.mapCenterBtn} onPress={centerMap} activeOpacity={0.8}>
            <Ionicons name="locate-outline" size={18} color={customerPalette.accent} />
          </TouchableOpacity>
        </View>

        {/* Sheet content */}
        <View style={[s.sheet, { paddingHorizontal: layout.gutter }]}>
          {/* Service chính */}
          <View style={s.card}>
            <View style={s.row}><Text style={s.sectionLabel}>Dịch vụ cần hỗ trợ</Text><Text style={s.count}>{1 + extra.length} dịch vụ</Text></View>
            <View style={s.serviceRow}>
              <View style={s.iconBox}><Ionicons name="construct-outline" size={20} color={customerPalette.accent} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.svcName}>{service?.name ?? "Đang tải dịch vụ…"}</Text>
                {!!service && <Text style={s.svcPrice}>Từ {service.priceDisplay}đ · dịch vụ chính</Text>}
              </View>
              <TouchableOpacity style={s.changeBtn} onPress={() => router.back()}>
                <Text style={s.changeBtnText}>Đổi</Text>
              </TouchableOpacity>
            </View>
            {/* Extra chips */}
            {extra.length > 0 && (
              <View style={s.extraChips}>
                {extra.map((id) => {
                  const svc = services.find((x) => x.id === id);
                  return svc ? (
                    <TouchableOpacity key={id} style={s.chip} onPress={() => toggleExtra(id)}>
                      <Text style={s.chipText}>{svc.name}</Text>
                      <Ionicons name="close" size={12} color={customerPalette.accent} />
                    </TouchableOpacity>
                  ) : null;
                })}
              </View>
            )}
            {/* Thêm dịch vụ scroll ngang */}
            <Text style={s.addLabel}>+ Thêm dịch vụ khác:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {addable.map((svc) => {
                  const on = extra.includes(svc.id);
                  return (
                    <TouchableOpacity key={svc.id} style={[s.addChip, on && s.addChipOn]} onPress={() => toggleExtra(svc.id)}>
                      <Text style={[s.addChipText, on && s.addChipTextOn]}>{on ? "✓ " : ""}{svc.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {/* Địa chỉ */}
          <View style={s.addrCard}>
            <Ionicons name="location" size={20} color={customerPalette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.addrLabel}>Địa chỉ gặp sự cố</Text>
              <TextInput
                style={s.addrText}
                value={addressText}
                onChangeText={setAddressText}
                placeholder="Nhập địa chỉ / mốc dễ nhận biết"
                placeholderTextColor="#9E9E9E"
                multiline
              />
            </View>
          </View>

          {/* Ghi chú */}
          <View style={s.noteBox}>
            <Ionicons name="create-outline" size={20} color="#5F6B7A" />
            <TextInput
              style={s.noteInput}
              placeholder="Ghi chú cho thợ (loại xe, màu xe, mốc dễ nhận…)"
              placeholderTextColor="#9E9E9E"
              value={note}
              onChangeText={setNote}
            />
          </View>

          {/* Ảnh hiện trường */}
          <View style={s.card}>
            <View style={s.row}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Ionicons name="camera-outline" size={16} color="#5F6B7A" accessible={false} /><Text style={s.sectionLabel}>Ảnh hiện trường</Text></View>
              <Text style={s.count}>{photos.length}/{MAX_PHOTOS}</Text>
            </View>
            <Text style={s.photoHint}>Chụp lỗi xe để thợ chuẩn bị đúng đồ nghề (chạm ảnh để phóng to)</Text>
            <View style={s.photoRow}>
              {photos.map((p, idx) => (
                <View key={p.id} style={s.photoThumb}>
                  <TouchableOpacity
                    accessibilityLabel={`Xem phóng to ảnh ${idx + 1}`}
                    style={StyleSheet.absoluteFill}
                    onPress={() => setPreviewPhotoIdx(idx)}
                  >
                    <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    <View style={s.photoZoomHint}>
                      <Ionicons name="search" size={11} color="#FFF" />
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityLabel="Xóa ảnh" style={s.photoRemove} onPress={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}>
                    <Ionicons name="close" size={14} color="#FFF" />
                  </TouchableOpacity>
                </View>
              ))}
              {photos.length < MAX_PHOTOS && (
                <TouchableOpacity style={s.addPhoto} onPress={pickPhoto}>
                  <Ionicons name="camera-outline" size={22} color={customerPalette.accent} />
                  <Text style={s.addPhotoText}>Chụp</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <ImagePreviewModal
            visible={previewPhotoIdx !== null}
            urls={photos.map((p) => p.uri)}
            initialIndex={previewPhotoIdx ?? 0}
            title="Ảnh sự cố đính kèm"
            onClose={() => setPreviewPhotoIdx(null)}
          />

          {/* Phí call-out */}
          <View style={s.feeCard}>
            <Text style={s.feeTitle}>Phí xuất phát (Call-out fee)</Text>
            <Text style={s.feeAmount}>{callOutFee != null ? formatVND(callOutFee) : "—"}</Text>
            <Text style={s.feeDesc}>Bao gồm toàn bộ chi phí thợ mang đồ nghề di chuyển tận nơi.</Text>
          </View>

          {/* CTA */}
          <TouchableOpacity style={[s.cta, layout.isCompact && { flexWrap: 'wrap', gap: 8 }, (submitting || !service || !addressText.trim()) && s.ctaDisabled]} onPress={handleConfirm} disabled={submitting || !service || !addressText.trim()} activeOpacity={0.85}>
            {submitting ? <ActivityIndicator color="#FFF" /> : (
              <>
                <Ionicons name="radio-outline" size={22} color="#FFF" />
                <Text style={s.ctaText}>Xác nhận & Tìm thợ ngay</Text>
                <View style={s.ctaFee}><Text style={s.ctaFeeText}>{formatVND(callOutFee)}</Text></View>
              </>
            )}
          </TouchableOpacity>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}><Ionicons name="shield-checkmark-outline" size={16} color="#5F6B7A" accessible={false} /><Text style={s.trust}>Cam kết minh bạch • Chỉ trả khi đồng ý báo giá</Text></View>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8F9FA" },
  topBar: { height: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, backgroundColor: "#F8F9FA" },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB" },
  topTitle: { flex: 1, textAlign: "center", fontSize: 16, fontWeight: "800", color: "#212121" },
  topSpacer: { width: 40, height: 40 },
  scroll: { paddingBottom: 32 },
  mapPlaceholder: {
    height: 210, backgroundColor: customerPalette.soft, position: "relative", overflow: "hidden",
  },
  mapPin: { width: 42, height: 42, borderRadius: 21, backgroundColor: customerPalette.accent, alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "rgba(255,255,255,0.82)", shadowColor: customerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
  mapAddr: { fontSize: 12, color: "#424242", fontWeight: "600" },
  mapAcc: { fontSize: 12, color: customerPalette.accent, fontWeight: "700", marginTop: 2 },
  addrPill: { position: "absolute", bottom: 12, left: 12, right: 58, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.94)", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  mapCenterBtn: { position: "absolute", top: 12, right: 12, width: 36, height: 36, borderRadius: 11, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", shadowColor: "#0F172A", shadowOpacity: 0.14, shadowRadius: 5, elevation: 3 },
  sheet: {
    backgroundColor: "#FFF", borderTopLeftRadius: 24, borderTopRightRadius: 24,
    marginTop: -20, padding: 16, gap: 12,
    shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 8,
  },
  card: { backgroundColor: "#F5F5F5", borderRadius: 14, padding: 14, gap: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  count: { fontSize: 12, color: customerPalette.accent, fontWeight: "700" },
  serviceRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: customerPalette.soft, alignItems: "center", justifyContent: "center" },
  svcName: { fontSize: 14, fontWeight: "700", color: "#212121" },
  svcPrice: { fontSize: 12, color: "#5F6B7A" },
  changeBtn: { backgroundColor: "#E0E0E0", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  changeBtnText: { fontSize: 12, fontWeight: "700", color: "#212121" },
  extraChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: customerPalette.soft, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 12, fontWeight: "700", color: customerPalette.accent },
  addLabel: { fontSize: 12, color: "#667085", fontWeight: "600" },
  addChip: { borderWidth: 1.5, borderColor: "#E0E0E0", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5 },
  addChipOn: { backgroundColor: customerPalette.accent, borderColor: customerPalette.accent },
  addChipText: { fontSize: 12, fontWeight: "500", color: "#424242" },
  addChipTextOn: { color: "#FFF", fontWeight: "700" },
  addrCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "#FFF", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: customerPalette.border },
  addrLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  addrText: { fontSize: 13, color: "#212121", fontWeight: "500", marginTop: 2 },
  noteBox: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: "#E0E0E0" },
  noteInput: { flex: 1, fontSize: 13, color: "#212121" },
  photoHint: { fontSize: 12, color: "#5F6B7A", lineHeight: 18 },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  photoThumb: { width: 64, height: 64, borderRadius: 10, overflow: "hidden", backgroundColor: "#E0E0E0" },
  photoZoomHint: { position: "absolute", bottom: 3, right: 3, width: 18, height: 18, borderRadius: 9, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center" },
  photoRemove: { position: "absolute", top: 2, right: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  addPhoto: { width: 64, height: 64, borderRadius: 10, borderWidth: 1.5, borderColor: customerPalette.accent, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 2 },
  addPhotoText: { fontSize: 12, fontWeight: "700", color: customerPalette.accent },
  feeCard: { backgroundColor: "#F5F5F5", borderRadius: 12, padding: 14, gap: 4 },
  feeTitle: { fontSize: 13, fontWeight: "700", color: "#212121" },
  feeAmount: { fontSize: 20, fontWeight: "800", color: customerPalette.accent },
  feeDesc: { fontSize: 12, color: "#5F6B7A", lineHeight: 18 },
  cta: {
    flexDirection: "row", alignItems: "center", minHeight: 56, paddingVertical: 12, backgroundColor: customerPalette.accent,
    borderRadius: 14, paddingHorizontal: 16, justifyContent: "space-between",
    shadowColor: customerPalette.accent, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 10, elevation: 6,
  },
  ctaDisabled: { backgroundColor: "#BDBDBD", shadowOpacity: 0, elevation: 0 },
  ctaText: { flex: 1, fontSize: 15, fontWeight: "700", color: "#FFF", marginLeft: 8 },
  ctaFee: { backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  ctaFeeText: { fontSize: 13, fontWeight: "700", color: "#FFF" },
  trust: { fontSize: 12, color: "#5F6B7A", textAlign: "center" },
});
