/**
 * CustomerTrackingScreen — Native
 * Theo dõi đơn thật: trạng thái, vị trí thợ trên bản đồ, gọi thợ. Màn hình tự được chuyển theo trạng thái
 * đơn (xem useCustomerOrderRouting ở _layout).
 */
import { useEffect, useRef } from "react";
import { View, Text, StyleSheet, ScrollView, Alert, Linking } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { OsmMapView, OsmMapViewHandle } from "../../components/OsmMapView";
import { OrderPhotoGallery } from "../../components/OrderPhotoGallery";

import { useAuth } from "../../stores/AuthContext";
import { cancelOrder } from "../../api/orders";
import { ApiError } from "../../api/client";
import Toast from "react-native-toast-message";
import { ORDER_STATUS_LABEL } from "../../domain/status";
import { AuthPalettes } from "../../constants/theme";
import { PILOT_LOCATION } from "../../constants/data";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

const STEPS = [
  { label: "Đã nhận", icon: "checkmark" },
  { label: "Đang đến", icon: "navigate" },
  { label: "Đã tới", icon: "location" },
  { label: "Sửa chữa", icon: "build" },
] as const;

export default function TrackingScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder: live, setCurrentOrder, refreshCustomerOrder } = useAuth();
  const mapRef = useRef<OsmMapViewHandle | null>(null);
  const mechanicName = live?.partner?.fullName ?? "Thợ Fix&Go";
  const mechanicPhone = live?.partner?.phone ?? null;
  const statusLabel = live ? ORDER_STATUS_LABEL[live.status] : "";
  const arrived = live ? live.status !== "ASSIGNED" : false;
  const stepIndex = !live ? 1 : live.status === "ASSIGNED" ? 1
    : ["ARRIVED", "CHECKING", "WAITING_FOR_APPROVAL", "APPROVED"].includes(live.status) ? 2 : 3;

  const customerPoint = { latitude: live?.lat ?? PILOT_LOCATION.lat, longitude: live?.lng ?? PILOT_LOCATION.lng };
  const partnerLat = live?.partner?.lat;
  const partnerLng = live?.partner?.lng;
  const partnerPoint = partnerLat != null && partnerLng != null ? { latitude: partnerLat, longitude: partnerLng } : null;

  // Khi chuyển sang đơn hàng thứ 2, tự động di chuyển tâm bản đồ về vị trí của đơn mới
  useEffect(() => {
    if (!live?.id) return;
    mapRef.current?.animateToRegion(
      {
        latitude: live.lat ?? PILOT_LOCATION.lat,
        longitude: live.lng ?? PILOT_LOCATION.lng,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      },
      350
    );
  }, [live?.id, live?.lat, live?.lng]);

  // Chỉ cho hủy ở giai đoạn điều phối / thợ đang tới / đang kiểm tra. Từ khi khách duyệt báo giá (APPROVED,
  // IN_PROGRESS, PAUSED...) server từ chối hủy nên ẩn nút để khách không hiểu nhầm.
  const canCancel = !!live && ["ASSIGNED", "ARRIVED", "CHECKING"].includes(live.status);

  const handleCancel = () => {
    if (!live || !canCancel) return;
    Alert.alert(
      "Hủy yêu cầu?",
      `Thợ ${mechanicName} đang xử lý đơn này. Bạn có chắc muốn hủy chuyến cứu hộ?`,
      [
        { text: "Giữ lại", style: "cancel" },
        {
          text: "Hủy chuyến", style: "destructive", onPress: async () => {
            try {
              await cancelOrder(live.id, "CUSTOMER_CANCEL");
              setCurrentOrder(null);
              router.replace("/(customer)");
            } catch (e) {
              // Hủy thất bại (VD: thợ đã bắt đầu sửa): giữ nguyên đơn, báo lỗi rõ ràng và đồng bộ lại trạng thái.
              const msg = e instanceof ApiError ? e.message : "Không hủy được yêu cầu. Vui lòng thử lại.";
              Toast.show({ type: "error", text1: "Không thể hủy đơn", text2: msg });
              void refreshCustomerOrder();
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView key={live?.id ?? "tracking-empty"} style={s.safe}>
      <ScrollView contentContainerStyle={[s.content, layout.contentStyle]} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
        {/* Bản đồ: vị trí khách + thợ (nếu BE đã có toạ độ) */}
        <View style={[s.mapBox, { flexBasis: layout.mapHeight, minHeight: layout.mapHeight }]}>
          <OsmMapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ ...customerPoint, latitudeDelta: 0.02, longitudeDelta: 0.02 }}
            showRouteLine={!!partnerPoint}
            markers={[
              {
                id: 'customer',
                latitude: customerPoint.latitude,
                longitude: customerPoint.longitude,
                title: 'Vị trí của bạn',
                color: customerPalette.accent,
              },
              ...(partnerPoint
                ? [
                    {
                      id: 'partner',
                      latitude: partnerPoint.latitude,
                      longitude: partnerPoint.longitude,
                      title: mechanicName,
                      color: '#2E7D32',
                    },
                  ]
                : []),
            ]}
          />
          <View style={s.etaPill}>
            <TouchableOpacity
              onPress={() => router.replace("/(customer)")}
              style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingRight: 8, marginRight: 4, borderRightWidth: 1, borderRightColor: "rgba(0,0,0,0.12)" }}
              accessibilityRole="button"
              accessibilityLabel="Về trang chủ"
            >
              <Ionicons name="chevron-back" size={15} color={customerPalette.accent} />
              <Text style={{ fontSize: 12, fontWeight: "800", color: customerPalette.accent }}>Trang chủ</Text>
            </TouchableOpacity>
            <View style={s.liveDot} />
            <Text style={s.etaText}>{statusLabel}</Text>
          </View>
          <View style={s.addrPill}>
            <Ionicons name="location" size={14} color={customerPalette.accent} />
            <Text style={s.addrPillText} numberOfLines={1}>{live?.addressText ?? ""}</Text>
          </View>
        </View>

        <View style={[s.sheet, { paddingHorizontal: layout.gutter }]}>
          {/* Header */}
          <View style={s.row}>
            <View style={{ flexShrink: 1 }}>
              <Text style={s.subLabel}>{arrived ? "Thợ đang xử lý tại chỗ" : "Thợ đang di chuyển tới bạn"}</Text>
              <Text style={s.etaBig}>{statusLabel}</Text>
            </View>
            {!!live && (
              <View style={s.statusBadge}>
                <Ionicons name="checkmark-circle" size={14} color="#FFF" />
                <Text style={s.statusBadgeText}>{live.orderCode}</Text>
              </View>
            )}
          </View>

          {/* Progress bar */}
          <View style={s.progressCard}>
            <View style={s.stepsRow}>
              {STEPS.map((st, i) => {
                const done = i < stepIndex, active = i === stepIndex;
                return (
                  <View key={st.label} style={s.stepItem}>
                    <View style={[s.stepDot, done && s.stepDone, active && s.stepActive]}>
                      <Ionicons name={(done ? "checkmark" : st.icon) as any} size={14} color="#FFF" />
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={s.stepLabels}>
              {STEPS.map((st, i) => (
                <Text key={st.label} style={[s.stepLabel, i === stepIndex && s.stepLabelActive]}>{st.label}</Text>
              ))}
            </View>
          </View>

          {/* Mechanic card */}
          <View style={s.mechCard}>
            <View style={s.mechAvatarBox}>
              <View style={s.mechInitial}><Text style={s.mechInitialText}>{mechanicName.trim().charAt(0).toUpperCase()}</Text></View>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.mechName}>{mechanicName}</Text>
              {!!mechanicPhone && <Text style={s.mechRatingCount}>{mechanicPhone}</Text>}
            </View>
          </View>

          {/* Scene photos attached by customer */}
          {(live?.photoUrls?.length ?? 0) > 0 && (
            <OrderPhotoGallery
              photoUrls={live?.photoUrls}
              label="Ảnh sự cố đính kèm"
              thumbSize={70}
              accentColor={customerPalette.accent}
            />
          )}

          {/* Action buttons */}
          <View style={s.actions}>
            {!!mechanicPhone && (
              <TouchableOpacity style={s.callBtn} onPress={() => Linking.openURL(`tel:${mechanicPhone}`)}>
                <Ionicons name="call" size={22} color="#FFF" />
                <Text style={s.callBtnText}>Gọi cho thợ</Text>
              </TouchableOpacity>
            )}
            {canCancel && (
              <TouchableOpacity
                style={s.cancelBtn}
                onPress={handleCancel}
                accessibilityRole="button"
                accessibilityLabel="Hủy yêu cầu cứu hộ"
              >
                <Ionicons name="close-circle-outline" size={20} color="#B42318" />
                <Text style={s.cancelText}>Hủy yêu cầu cứu hộ</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFF" },
  content: { flexGrow: 1 },
  mapBox: { flexGrow: 1, flexShrink: 0, backgroundColor: "#BBDEFB", position: "relative", alignItems: "center", justifyContent: "center" },
  etaPill: { position: "absolute", top: 16, left: 16, right: 60, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#2E7D32" },
  etaText: { fontSize: 14, fontWeight: "700", color: "#212121" },
  addrPill: { position: "absolute", bottom: 12, left: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, maxWidth: "80%" },
  addrPillText: { fontSize: 12, color: "#424242", fontWeight: "500" },
  sheet: { flexShrink: 0, backgroundColor: "#FFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -16, padding: 16, gap: 14, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 12, elevation: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  subLabel: { fontSize: 12, color: customerPalette.accent, fontWeight: "700", textTransform: "uppercase" },
  etaBig: { fontSize: 24, fontWeight: "800", color: "#212121" },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#2E7D32", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  statusBadgeText: { fontSize: 12, fontWeight: "700", color: "#FFF" },
  progressCard: { backgroundColor: "#F5F5F5", borderRadius: 14, padding: 12, gap: 8 },
  stepsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepItem: { flex: 1, alignItems: "center" },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#E0E0E0", alignItems: "center", justifyContent: "center" },
  stepDone: { backgroundColor: customerPalette.accent },
  stepActive: { backgroundColor: customerPalette.accentPressed, borderWidth: 3, borderColor: customerPalette.border },
  stepLabels: { flexDirection: "row", justifyContent: "space-between" },
  stepLabel: { fontSize: 12, color: "#5F6B7A", width: "25%", textAlign: "center" },
  stepLabelActive: { color: customerPalette.accent, fontWeight: "700" },
  mechCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#F8F9FA", borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "#E0E0E0" },
  mechAvatarBox: { width: 64, height: 64, borderRadius: 12, overflow: "hidden", position: "relative" },
  mechInitial: { width: "100%", height: "100%", backgroundColor: customerPalette.soft, alignItems: "center", justifyContent: "center" },
  mechInitialText: { fontSize: 24, fontWeight: "800", color: customerPalette.accent },
  mechName: { flexShrink: 1, fontSize: 17, fontWeight: "700", color: "#212121" },
  mechRatingCount: { fontSize: 12, color: "#5F6B7A", fontWeight: "400" },
  actions: { gap: 10 },
  callBtn: { minHeight: 52, padding: 12, backgroundColor: customerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  callBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 15, fontWeight: "700", color: "#FFF" },
  cancelBtn: { minHeight: 48, padding: 12, borderWidth: 1, borderColor: "#FECDCA", backgroundColor: "#FFF5F5", borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  cancelText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: "700", color: "#B42318" },
});
