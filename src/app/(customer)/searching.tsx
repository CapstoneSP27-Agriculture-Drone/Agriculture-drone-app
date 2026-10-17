/**
 * CustomerRadarSearchingScreen — Native
 * Port: animate-ping → Animated API vòng lặp, div→View, interval giữ nguyên.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { View, Text, StyleSheet, Animated, Linking, ScrollView } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../stores/AuthContext";
import { cancelOrder } from "../../api/orders";
import { AuthPalettes } from "../../constants/theme";
import { SUPPORT_PHONE } from "../../constants/data";
import { formatVND } from "../../domain/money";
import { ORDER_STATUS_LABEL } from "../../domain/status";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

const MESSAGES = [
  "Đã gửi tín hiệu cứu hộ tới các thợ gần vị trí của bạn...",
  "Nếu chưa ai nhận, hệ thống tự mở rộng bán kính tìm thợ...",
  "Bạn có thể hủy bất cứ lúc nào trước khi thợ tới nơi.",
];

export default function SearchingScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder, setCurrentOrder } = useAuth();
  const [seconds, setSeconds] = useState(0);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [showCancel, setShowCancel] = useState(false);

  const orderId = currentOrder?.id;
  const orderStatus = currentOrder?.status;
  const isSearchingStatus =
    !orderStatus || orderStatus === "PENDING_CONFIRMATION" || orderStatus === "REQUESTED";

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

  const ring1Scale = ring1.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.3] });
  const ring1Opacity = ring1.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 0.15, 0] });
  const ring2Scale = ring2.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.1] });
  const ring2Opacity = ring2.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.3, 0.12, 0] });

  return (
    <SafeAreaView key={orderId ?? "searching-empty"} style={s.safe}>
      <ScrollView style={s.scroll} contentContainerStyle={[layout.contentStyle, { flexGrow: 1 }]} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
      {/* Power saving banner */}
      <View style={[s.banner, { paddingHorizontal: layout.gutter }]}>
        <Ionicons name="flash" size={16} color="#FFD600" />
        <Text style={s.bannerText}>Chế độ tiết kiệm pin tự động bật</Text>
        <Text style={s.bannerRight}>Màn hình tối ưu</Text>
      </View>

      {/* Radar canvas */}
      <View style={[s.radarBg, { height: layout.radarHeight }]}>
        {/* Animated rings */}
        <Animated.View style={[s.ring, { transform: [{ scale: ring1Scale }], opacity: ring1Opacity }]} />
        <Animated.View style={[s.ring2, { transform: [{ scale: ring2Scale }], opacity: ring2Opacity }]} />

        {/* Static circles */}
        <View style={s.circleOuter} />
        <View style={s.circleMid} />
        <View style={s.circleInner} />

        {/* Center beacon */}
        <View style={s.centerBeacon}>
          <Ionicons name="alert-circle" size={32} color="#FFF" />
        </View>
        <View style={s.centerLabel}><Text style={s.centerLabelText}>Vị trí của bạn</Text></View>

        {/* Connecting badge */}
        <View style={s.connectBadge}>
          <View style={s.connectDot} />
          <Text style={s.connectText}>Đang tìm thợ gần bạn</Text>
        </View>
      </View>

      {/* Content deck */}
      <View style={[s.deck, { paddingHorizontal: layout.gutter, gap: layout.sectionGap }]}>
        {/* Status bar */}
        <View style={s.statusBar}>
          <Ionicons name="cellular" size={18} color={customerPalette.accent} />
          <Text style={s.statusText} numberOfLines={1}>
            {currentOrder ? `Đơn ${currentOrder.orderCode} · ${ORDER_STATUS_LABEL[currentOrder.status]}` : MESSAGES[tickerIdx]}
          </Text>
        </View>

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
            <Text style={s.hotline}>Cần hỗ trợ? Gọi <Text style={s.hotlineNum}>{SUPPORT_PHONE}</Text></Text>
          </TouchableOpacity>
        )}
      </View>

      </ScrollView>
      {/* Cancel modal */}
      {showCancel && (
        <View style={s.overlay}>
          <View style={s.modal}>
            <View style={s.warningIcon}><Ionicons name="warning" size={28} color="#C62828" /></View>
            <Text style={s.modalTitle}>Xác nhận hủy yêu cầu?</Text>
            <Text style={s.modalBody}>Hệ thống đang tìm thợ cho yêu cầu này. Bạn có chắc muốn hủy?</Text>
            <TouchableOpacity style={s.modalKeep} onPress={() => setShowCancel(false)}>
              <Text style={s.modalKeepText}>Tiếp tục tìm thợ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.modalCancel} onPress={() => { setShowCancel(false); handleCancel(); }}>
              <Text style={s.modalCancelText}>Đồng ý hủy yêu cầu</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const RADAR_SIZE = 260;
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1A2130" },
  scroll: { flex: 1, backgroundColor: '#F8F9FA' },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#263041" },
  bannerText: { flex: 1, fontSize: 12, color: "#E0E0E0" },
  bannerRight: { fontSize: 12, color: "#5F6B7A" },
  radarBg: { backgroundColor: "#1A2130", alignItems: "center", justifyContent: "center", height: 300, position: "relative", overflow: 'hidden' },
  ring: { position: "absolute", width: RADAR_SIZE, height: RADAR_SIZE, borderRadius: RADAR_SIZE / 2, backgroundColor: customerPalette.accent },
  ring2: { position: "absolute", width: RADAR_SIZE * 0.78, height: RADAR_SIZE * 0.78, borderRadius: RADAR_SIZE / 2, backgroundColor: customerPalette.accent },
  circleOuter: { position: "absolute", width: 240, height: 240, borderRadius: 120, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  circleMid: { position: "absolute", width: 170, height: 170, borderRadius: 85, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  circleInner: { position: "absolute", width: 100, height: 100, borderRadius: 50, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  centerBeacon: { width: 64, height: 64, borderRadius: 32, backgroundColor: customerPalette.accent, alignItems: "center", justifyContent: "center", shadowColor: customerPalette.accent, shadowOpacity: 0.7, shadowRadius: 16, elevation: 10 },
  centerLabel: { marginTop: 6, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  centerLabelText: { fontSize: 12, fontWeight: "700", color: "#FFF" },
  connectBadge: { position: "absolute", bottom: 16, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  connectDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#69F0AE" },
  connectText: { fontSize: 12, color: "#E0E0E0" },
  deck: { flexGrow: 1, backgroundColor: "#F8F9FA", borderTopLeftRadius: 20, borderTopRightRadius: 20, marginTop: -16, padding: 16, paddingBottom: 24, gap: 12 },
  statusBar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#FFF", borderRadius: 12, padding: 12, shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 4, elevation: 2 },
  statusText: { flex: 1, fontSize: 13, color: "#424242" },
  timerCard: { flexDirection: "row", flexWrap: 'wrap', gap: 12, justifyContent: "space-between", alignItems: "center", backgroundColor: "#FFF", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: "#E0E0E0" },
  timerLabel: { fontSize: 12, color: "#5F6B7A", textTransform: "uppercase", fontWeight: "700" },
  timerValue: { fontSize: 28, fontWeight: "800", color: customerPalette.accent, marginTop: 2 },
  timerEta: { fontSize: 20, fontWeight: "700", color: "#2E7D32", marginTop: 2 },
  tickerCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "#FFF", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#E0E0E0" },
  tickerMsg: { fontSize: 13, color: "#212121", fontWeight: "500", lineHeight: 20 },
  tickerSub: { fontSize: 12, color: "#5F6B7A", marginTop: 4 },
  cancelBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 48, backgroundColor: "#FFF", borderRadius: 14, borderWidth: 1, borderColor: "#E0E0E0" },
  cancelText: { fontSize: 15, fontWeight: "700", color: "#424242" },
  hotline: { fontSize: 13, color: "#5F6B7A", textAlign: "center" },
  hotlineNum: { color: customerPalette.accent, fontWeight: "700" },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end", padding: 16 },
  modal: { backgroundColor: "#FFF", borderRadius: 20, padding: 24, gap: 12 },
  warningIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#FFEBEE", alignItems: "center", justifyContent: "center", alignSelf: "center" },
  modalTitle: { fontSize: 18, fontWeight: "700", color: "#212121", textAlign: "center" },
  modalBody: { fontSize: 13, color: "#5F6B7A", textAlign: "center", lineHeight: 20 },
  modalKeep: { height: 50, backgroundColor: customerPalette.accent, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  modalKeepText: { fontSize: 15, fontWeight: "700", color: "#FFF" },
  modalCancel: { height: 44, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  modalCancelText: { fontSize: 15, fontWeight: "700", color: "#C62828" },
});
