/**
 * CustomerRadarSearchingScreen — Native + Real-time OSM Map
 * Hiển thị bản đồ vị trí thực tế của khách hàng, các thợ cứu hộ đang hoạt động xung quanh
 * và hiệu ứng sóng Radar quét bán kính theo phong cách Grab/Be.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { View, Text, StyleSheet, Animated, Linking, ScrollView } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../stores/AuthContext";
import { cancelOrder } from "../../api/orders";
import { AuthPalettes } from "../../constants/theme";
import { PILOT_LOCATION, SUPPORT_PHONE } from "../../constants/data";
import { formatVND } from "../../domain/money";
import { ORDER_STATUS_LABEL } from "../../domain/status";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";
import { OsmMapView, OsmMapViewHandle, OsmMarkerItem } from "../../components/OsmMapView";

const customerPalette = AuthPalettes.customer;
const MECHANIC_MARKER_COLOR = "#1565C0";

const MESSAGES = [
  "Đã gửi tín hiệu cứu hộ tới các thợ gần vị trí của bạn...",
  "Nếu chưa ai nhận, hệ thống tự mở rộng bán kính tìm thợ...",
  "Bạn có thể hủy bất cứ lúc nào trước khi thợ tới nơi.",
];

/**
 * Tạo danh sách 4 thợ cứu hộ giả lập xung quanh tọa độ khách hàng (bán kính ~450m - 950m).
 * Dùng hàm băm tất định (deterministic seed) theo orderId để vị trí các chấm thợ
 * cố định trong suốt phiên tìm kiếm, tuyệt đối không bị nhảy loạn xạ khi re-render mỗi giây.
 */
function buildNearbyMechanicMarkers(
  baseLat: number,
  baseLng: number,
  seedKey: string
): OsmMarkerItem[] {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const seededUnit = (salt: number) => {
    const x = Math.sin((hash ^ salt) * 0.0001) * 10000;
    return x - Math.floor(x);
  };

  // 4 góc phần tư quanh khách hàng (Đông Bắc, Tây Bắc, Đông Nam, Tây Nam)
  // Độ lệch 0.0042 -> 0.0082 độ tương đương ~450m -> ~950m
  const quadrants = [
    { latSign: 1, lngSign: 1, label: "Thợ cứu hộ quanh đây (~500m)" },
    { latSign: 1, lngSign: -1, label: "Thợ cứu hộ quanh đây (~650m)" },
    { latSign: -1, lngSign: 1, label: "Thợ cứu hộ quanh đây (~750m)" },
    { latSign: -1, lngSign: -1, label: "Thợ cứu hộ quanh đây (~900m)" },
  ];

  return quadrants.map((q, idx) => {
    const latOffset = (0.0042 + seededUnit(idx * 17 + 3) * 0.0038) * q.latSign;
    const lngOffset = (0.0042 + seededUnit(idx * 31 + 11) * 0.004) * q.lngSign;
    return {
      id: `nearby-mechanic-${idx + 1}`,
      latitude: Number((baseLat + latOffset).toFixed(6)),
      longitude: Number((baseLng + lngOffset).toFixed(6)),
      title: q.label,
      color: MECHANIC_MARKER_COLOR,
    };
  });
}

export default function SearchingScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder, setCurrentOrder } = useAuth();
  const [seconds, setSeconds] = useState(0);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [showCancel, setShowCancel] = useState(false);
  const [showNearbyMechanics, setShowNearbyMechanics] = useState(true);
  const mapRef = useRef<OsmMapViewHandle>(null);

  const orderId = currentOrder?.id;
  const orderStatus = currentOrder?.status;
  const isSearchingStatus =
    !orderStatus || orderStatus === "PENDING_CONFIRMATION" || orderStatus === "REQUESTED";

  // Tọa độ gốc của khách hàng (ưu tiên tọa độ đơn hàng thực tế, fallback về PILOT_LOCATION)
  const customerCoords = useMemo(() => {
    const lat =
      typeof currentOrder?.lat === "number" && Number.isFinite(currentOrder.lat)
        ? currentOrder.lat
        : PILOT_LOCATION.lat;
    const lng =
      typeof currentOrder?.lng === "number" && Number.isFinite(currentOrder.lng)
        ? currentOrder.lng
        : PILOT_LOCATION.lng;
    return { latitude: lat, longitude: lng };
  }, [currentOrder?.lat, currentOrder?.lng]);

  // Danh sách các thợ xung quanh cố định theo orderId + tọa độ khách hàng
  const nearbyMechanicMarkers = useMemo(() => {
    const simulated = buildNearbyMechanicMarkers(
      customerCoords.latitude,
      customerCoords.longitude,
      orderId ?? "default-order-seed"
    );

    if (
      currentOrder?.partner?.lat != null &&
      currentOrder?.partner?.lng != null &&
      Number.isFinite(currentOrder.partner.lat) &&
      Number.isFinite(currentOrder.partner.lng)
    ) {
      return [
        {
          id: "assigned-mechanic",
          latitude: currentOrder.partner.lat,
          longitude: currentOrder.partner.lng,
          title: currentOrder.partner.fullName || "Thợ cứu hộ quanh đây",
          color: MECHANIC_MARKER_COLOR,
        },
        ...simulated.slice(0, 3),
      ];
    }

    return simulated;
  }, [
    orderId,
    customerCoords.latitude,
    customerCoords.longitude,
    currentOrder?.partner?.lat,
    currentOrder?.partner?.lng,
    currentOrder?.partner?.fullName,
  ]);

  // Tổng hợp danh sách Markers truyền vào OsmMapView
  const mapMarkers = useMemo<OsmMarkerItem[]>(() => {
    const customerMarker: OsmMarkerItem = {
      id: "customer",
      latitude: customerCoords.latitude,
      longitude: customerCoords.longitude,
      title: "Vị trí của bạn",
      color: customerPalette.accent,
    };
    return showNearbyMechanics
      ? [customerMarker, ...nearbyMechanicMarkers]
      : [customerMarker];
  }, [customerCoords.latitude, customerCoords.longitude, nearbyMechanicMarkers, showNearbyMechanics]);

  // Animated radar rings
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;

  // Khi ID đơn hàng thay đổi sang đơn mới, lập tức reset toàn bộ bộ đếm và UI modal về trạng thái ban đầu
  const prevOrderIdRef = useRef<string | undefined>(undefined);
  const orderStartMsRef = useRef<number>(Date.now());

  useEffect(() => {
    if (orderId !== prevOrderIdRef.current) {
      prevOrderIdRef.current = orderId;
      orderStartMsRef.current = Date.now();
      setSeconds(0);
      setTickerIdx(0);
      setShowCancel(false);
    }
  }, [orderId]);

  // Quản lý vòng đời Animation + Timer gắn chặt với Focus của màn hình, orderId và trạng thái đơn
  useFocusEffect(
    useCallback(() => {
      if (!orderId || !isSearchingStatus) {
        setSeconds(0);
        return;
      }

      // Nếu là đơn vừa mới tạo, bắt đầu từ 00:00 (dựa trên mốc orderStartMsRef)
      const calcElapsed = () =>
        Math.max(0, Math.floor((Date.now() - orderStartMsRef.current) / 1000));

      setSeconds(calcElapsed());

      const makePingLoop = (anim: Animated.Value, delay: number) => {
        anim.setValue(0);
        return Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(anim, { toValue: 1, duration: 2000, useNativeDriver: true }),
            Animated.timing(anim, { toValue: 0, duration: 0, useNativeDriver: true }),
          ])
        );
      };

      const loop1 = makePingLoop(ring1, 0);
      const loop2 = makePingLoop(ring2, 800);
      loop1.start();
      loop2.start();

      const secTimer = setInterval(() => {
        setSeconds(calcElapsed());
      }, 1000);

      const tickerTimer = setInterval(() => {
        setTickerIdx((i) => (i + 1) % MESSAGES.length);
      }, 3500);

      return () => {
        clearInterval(secTimer);
        clearInterval(tickerTimer);
        loop1.stop();
        loop2.stop();
      };
    }, [orderId, isSearchingStatus, ring1, ring2])
  );

  const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
  const secs = (seconds % 60).toString().padStart(2, "0");

  const handleRecenter = useCallback(() => {
    mapRef.current?.animateToRegion(
      {
        latitude: customerCoords.latitude,
        longitude: customerCoords.longitude,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015,
      },
      450
    );
  }, [customerCoords.latitude, customerCoords.longitude]);

  const handleCancel = async () => {
    if (!currentOrder) { router.replace("/(customer)"); return; }
    try {
      await cancelOrder(currentOrder.id, "CUSTOMER_CANCEL");
    } finally {
      setSeconds(0);
      setCurrentOrder(null);
      router.replace("/(customer)");
    }
  };

  const ring1Scale = ring1.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1.35] });
  const ring1Opacity = ring1.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.38, 0.16, 0] });
  const ring2Scale = ring2.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1.1] });
  const ring2Opacity = ring2.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.28, 0.12, 0] });

  const mapContainerHeight = Math.max(layout.radarHeight, 320);

  return (
    <SafeAreaView key={orderId ?? "searching-empty"} style={s.safe}>
      <ScrollView
        style={s.scroll}
        contentContainerStyle={[layout.contentStyle, { flexGrow: 1 }]}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        {/* Power saving & live GPS banner */}
        <View style={[s.banner, { paddingHorizontal: layout.gutter }]}>
          <TouchableOpacity
            onPress={() => router.replace("/(customer)")}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Về trang chủ"
          >
            <Ionicons name="chevron-back" size={16} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>Trang chủ</Text>
          </TouchableOpacity>
          <Ionicons name="navigate-circle" size={16} color="#69F0AE" />
          <Text style={s.bannerText} numberOfLines={1}>Định vị GPS đang bật</Text>
          <Text style={s.bannerRight}>~1.5km</Text>
        </View>

        {/* Real-time Map + Radar Overlay */}
        <View style={[s.mapSection, { height: mapContainerHeight }]}>
          <OsmMapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{
              latitude: customerCoords.latitude,
              longitude: customerCoords.longitude,
              latitudeDelta: 0.015,
              longitudeDelta: 0.015,
            }}
            markers={mapMarkers}
            showRouteLine={false}
            zoomEnabled={true}
            scrollEnabled={true}
          />

          {/* Radar scanning overlay (pointerEvents="none" để không chặn thao tác vuốt/zoom bản đồ) */}
          <View style={s.radarOverlay} pointerEvents="none">
            <Animated.View
              style={[s.ring, { transform: [{ scale: ring1Scale }], opacity: ring1Opacity }]}
            />
            <Animated.View
              style={[s.ring2, { transform: [{ scale: ring2Scale }], opacity: ring2Opacity }]}
            />
            <View style={s.circleOuter} />
            <View style={s.circleMid} />
          </View>

          {/* Top Floating Controls: Trust Badge (Trái) + Nút Recenter (Phải) */}
          <View style={[s.mapTopBar, { paddingHorizontal: layout.gutter }]} pointerEvents="box-none">
            <TouchableOpacity
              style={s.connectBadge}
              onPress={() => setShowNearbyMechanics((prev) => !prev)}
            >
              <View style={s.connectDot} />
              <Text style={s.connectText} numberOfLines={1}>
                🔧 Đang kết nối {nearbyMechanicMarkers.length} thợ gần bạn...
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.recenterBtn} onPress={handleRecenter}>
              <Ionicons name="locate" size={20} color={customerPalette.accent} />
            </TouchableOpacity>
          </View>

          {/* Chú thích Marker + Địa chỉ cứu hộ ở đáy bản đồ */}
          <View style={[s.mapBottomBar, { paddingHorizontal: layout.gutter }]} pointerEvents="box-none">
            <View style={s.legendPill}>
              <View style={s.legendItem}>
                <View style={[s.legendDot, { backgroundColor: customerPalette.accent }]} />
                <Text style={s.legendText}>Vị trí của bạn</Text>
              </View>
              <View style={s.legendDivider} />
              <View style={s.legendItem}>
                <View style={[s.legendDot, { backgroundColor: MECHANIC_MARKER_COLOR }]} />
                <Text style={s.legendText}>Thợ cứu hộ quanh đây</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Bottom Sheet / Content deck */}
        <View style={[s.deck, { paddingHorizontal: layout.gutter, gap: layout.sectionGap }]}>
          <View style={s.sheetHandle} />

          {/* Status bar */}
          <View style={s.statusBar}>
            <Ionicons name="cellular" size={18} color={customerPalette.accent} />
            <Text style={s.statusText} numberOfLines={1}>
              {currentOrder
                ? `Đơn ${currentOrder.orderCode} · ${ORDER_STATUS_LABEL[currentOrder.status]}`
                : MESSAGES[tickerIdx]}
            </Text>
          </View>

          {/* Thông tin dịch vụ & vị trí */}
          {currentOrder && (
            <View style={s.locationCard}>
              <View style={s.locationIconWrap}>
                <Ionicons name="location" size={18} color={customerPalette.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.locationService} numberOfLines={1}>
                  {currentOrder.serviceName || "Cứu hộ xe máy lưu động"}
                </Text>
                <Text style={s.locationAddress} numberOfLines={2}>
                  {currentOrder.addressText ||
                    `${customerCoords.latitude.toFixed(5)}, ${customerCoords.longitude.toFixed(5)}`}
                </Text>
              </View>
            </View>
          )}

          {/* Timer */}
          <View style={s.timerCard}>
            <View>
              <Text style={s.timerLabel}>Thời gian tìm kiếm</Text>
              <Text style={s.timerValue}>{mins}:{secs}</Text>
            </View>
            {currentOrder && (
              <View style={{ alignItems: "flex-end" }}>
                <Text style={s.timerLabel}>Phí xuất phát</Text>
                <Text style={s.timerEta}>{formatVND(currentOrder.callOutFee)}</Text>
              </View>
            )}
          </View>

          {/* Ticker */}
          <View style={s.tickerCard}>
            <Ionicons name="sync" size={22} color={customerPalette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.tickerMsg}>{MESSAGES[tickerIdx]}</Text>
            </View>
          </View>

          {/* Cancel */}
          <TouchableOpacity style={s.cancelBtn} onPress={() => setShowCancel(true)}>
            <Ionicons name="close-circle-outline" size={20} color="#5F6B7A" />
            <Text style={s.cancelText}>Hủy tìm kiếm cứu hộ</Text>
          </TouchableOpacity>

          {!!SUPPORT_PHONE && (
            <TouchableOpacity onPress={() => Linking.openURL(`tel:${SUPPORT_PHONE}`)}>
              <Text style={s.hotline}>
                Cần hỗ trợ? Gọi <Text style={s.hotlineNum}>{SUPPORT_PHONE}</Text>
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Cancel modal */}
      {showCancel && (
        <View style={s.overlay}>
          <View style={s.modal}>
            <View style={s.warningIcon}>
              <Ionicons name="warning" size={28} color="#C62828" />
            </View>
            <Text style={s.modalTitle}>Xác nhận hủy yêu cầu?</Text>
            <Text style={s.modalBody}>
              Hệ thống đang tìm thợ cho yêu cầu này. Bạn có chắc muốn hủy?
            </Text>
            <TouchableOpacity style={s.modalKeep} onPress={() => setShowCancel(false)}>
              <Text style={s.modalKeepText}>Tiếp tục tìm thợ</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.modalCancel}
              onPress={() => {
                setShowCancel(false);
                handleCancel();
              }}
            >
              <Text style={s.modalCancelText}>Đồng ý hủy yêu cầu</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const RADAR_SIZE = 240;
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1A2130" },
  scroll: { flex: 1, backgroundColor: "#F8F9FA" },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#1E293B",
  },
  bannerText: { flex: 1, fontSize: 12, color: "#E2E8F0", fontWeight: "600" },
  bannerRight: { fontSize: 12, color: "#94A3B8", fontWeight: "600" },
  mapSection: {
    backgroundColor: "#E8F0EA",
    position: "relative",
    overflow: "hidden",
  },
  radarOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    borderRadius: RADAR_SIZE / 2,
    backgroundColor: customerPalette.accent,
    borderWidth: 1.5,
    borderColor: customerPalette.accent,
  },
  ring2: {
    position: "absolute",
    width: RADAR_SIZE * 0.76,
    height: RADAR_SIZE * 0.76,
    borderRadius: (RADAR_SIZE * 0.76) / 2,
    backgroundColor: customerPalette.accent,
  },
  circleOuter: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: "rgba(230, 81, 0, 0.22)",
    backgroundColor: "rgba(230, 81, 0, 0.03)",
  },
  circleMid: {
    position: "absolute",
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 1,
    borderColor: "rgba(230, 81, 0, 0.28)",
  },
  mapTopBar: {
    position: "absolute",
    top: 12,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  connectBadge: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(15, 23, 42, 0.88)",
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 4,
  },
  connectDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#69F0AE",
  },
  connectText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  recenterBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 4,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  mapBottomBar: {
    position: "absolute",
    bottom: 24,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  legendPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#1E293B",
  },
  legendDivider: {
    width: 1,
    height: 12,
    backgroundColor: "#CBD5E1",
  },
  deck: {
    flexGrow: 1,
    backgroundColor: "#F8F9FA",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    marginTop: -16,
    padding: 16,
    paddingBottom: 24,
    gap: 12,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
    alignSelf: "center",
    marginBottom: 2,
  },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF",
    borderRadius: 12,
    padding: 12,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  statusText: { flex: 1, fontSize: 13, color: "#424242", fontWeight: "600" },
  locationCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFF",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  locationIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFF3E0",
    alignItems: "center",
    justifyContent: "center",
  },
  locationService: {
    fontSize: 13,
    fontWeight: "700",
    color: "#212121",
  },
  locationAddress: {
    fontSize: 12,
    color: "#5F6B7A",
    marginTop: 2,
  },
  timerCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFF",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  timerLabel: {
    fontSize: 12,
    color: "#5F6B7A",
    textTransform: "uppercase",
    fontWeight: "700",
  },
  timerValue: {
    fontSize: 28,
    fontWeight: "800",
    color: customerPalette.accent,
    marginTop: 2,
  },
  timerEta: { fontSize: 20, fontWeight: "700", color: "#2E7D32", marginTop: 2 },
  tickerCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#FFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  tickerMsg: { fontSize: 13, color: "#212121", fontWeight: "500", lineHeight: 20 },
  cancelBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    backgroundColor: "#FFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  cancelText: { fontSize: 15, fontWeight: "700", color: "#424242" },
  hotline: { fontSize: 13, color: "#5F6B7A", textAlign: "center" },
  hotlineNum: { color: customerPalette.accent, fontWeight: "700" },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
    padding: 16,
  },
  modal: { backgroundColor: "#FFF", borderRadius: 20, padding: 24, gap: 12 },
  warningIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFEBEE",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  modalTitle: { fontSize: 18, fontWeight: "700", color: "#212121", textAlign: "center" },
  modalBody: { fontSize: 13, color: "#5F6B7A", textAlign: "center", lineHeight: 20 },
  modalKeep: {
    height: 50,
    backgroundColor: customerPalette.accent,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  modalKeepText: { fontSize: 15, fontWeight: "700", color: "#FFF" },
  modalCancel: {
    height: 44,
    backgroundColor: "#F5F5F5",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: { fontSize: 15, fontWeight: "700", color: "#C62828" },
});

