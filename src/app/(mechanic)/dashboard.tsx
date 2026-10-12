/**
 * MechanicDashboardScreen — Native
 * Port: navigator.vibrate → expo-haptics, <a> → Linking,
 *       heatmap div → ImageBackground, grid → flexWrap View.
 */
import { useState, useEffect, useRef } from "react";
import { AppState, AppStateStatus, View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { formatVND } from "../../domain/money";
import { ORDER_STATUS_LABEL } from "../../domain/status";
import { Offer, acceptOffer, declineOffer, updatePresence, listOffers } from "../../api/partner";
import { AuthPalettes } from "../../constants/theme";
import PartnerBottomNav from "../../components/PartnerBottomNav";

const partnerPalette = AuthPalettes.partner;

export default function MechanicDashboardScreen() {
  const { profile: partner, stats, handleLogout: logout } = useAuth();
  const [isReady, setIsReady] = useState(true);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [secsLeft, setSecsLeft] = useState(60);
  const [accepting, setAccepting] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const appStateRef = useRef<AppStateStatus>('active');
  const pollInFlight = useRef(false);

  // Theo dõi AppState để không poll khi app vào background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { appStateRef.current = s; });
    return () => sub.remove();
  }, []);

  // ── Poll /partner/offers mỗi 4s (thay thế fake setTimeout demo) ─────────
  useEffect(() => {
    const poll = async () => {
      if (!isReady || appStateRef.current !== 'active' || pollInFlight.current) return;
      pollInFlight.current = true;
      try {
        const offers = await listOffers();
        const top = offers[0] ?? null;
        setOffer((prev) => {
          // Đơn mới: rung + reset đồng hồ
          if (top && prev?.assignmentId !== top.assignmentId) {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setSecsLeft(top.expiresAt
              ? Math.max(0, Math.round((new Date(top.expiresAt).getTime() - Date.now()) / 1000))
              : 60);
          }
          return top;
        });
      } catch { /* bỏ qua lỗi mạng, thử lại lần sau */ } finally {
        pollInFlight.current = false;
      }
    };
    void poll(); // lần đầu ngay lập tức
    const id = setInterval(poll, 4000);
    return () => clearInterval(id);
  }, [isReady]);

  // Đồng hồ đếm ngược hiệu lực offer
  useEffect(() => {
    if (!offer || secsLeft <= 0) return;
    const t = setInterval(() => setSecsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [offer, secsLeft]);

  const handleAccept = async () => {
    if (!offer) return;
    setAccepting(true);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      await acceptOffer(offer.assignmentId);
      router.push("/(mechanic)/navigation");
    } catch (e: any) {
      setLiveError(e.message ?? "Không nhận được đơn.");
    } finally {
      setAccepting(false);
    }
  };

  const handleDecline = () => {
    if (offer) declineOffer(offer.assignmentId).catch(() => {});
    setOffer(null);
  };

  const handleToggleReady = async () => {
    const next = !isReady;
    setIsReady(next);
    try {
      await updatePresence(next ? "ONLINE" : "OFFLINE");
    } catch {}
    Toast.show({ type: "info", text1: next ? "Bạn đang sẵn sàng nhận đơn" : "Tạm nghỉ — không nhận đơn mới" });
  };

  const displayName = partner?.fullName ?? "Nguyễn Văn Tuấn";
  const partnerLabel = partner?.partnerType === "SHOP" ? "Chủ tiệm sửa xe" : partner?.partnerType === "SHOP_STAFF" ? "Nhân viên tiệm" : "Thợ cá nhân Fix&Go";
  const progressPercent = Math.min(100, (secsLeft / 60) * 100);

  return (
    <SafeAreaView style={s.safe}>
      {/* Header */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <View style={s.logoBox}><Ionicons name="construct" size={18} color={partnerPalette.accent} /></View>
          <View>
            <Text style={s.name}>{displayName}</Text>
            <Text style={s.role}>{partnerLabel}</Text>
          </View>
        </View>
        <View style={s.headerRight}>
          <TouchableOpacity style={[s.readyBtn, isReady && s.readyBtnOn]} onPress={handleToggleReady}>
            <View style={[s.readyDot, isReady && s.readyDotOn]} />
            <Text style={[s.readyText, isReady && s.readyTextOn]}>{isReady ? "Sẵn sàng" : "Tạm nghỉ"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.logoutBtn} onPress={() => Alert.alert("Đăng xuất?", "", [{ text: "Hủy", style: "cancel" }, { text: "OK", onPress: () => logout() }])}>
            <Ionicons name="log-out-outline" size={20} color="#FFF" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {liveError && (
          <View style={s.errorBox}><Ionicons name="alert-circle" size={18} color="#E53935" /><Text style={s.errorText}>{liveError}</Text></View>
        )}

        {/* Stats */}
        <View style={s.statsRow}>
          <View style={s.statCard}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={s.statLabel}>Hôm nay</Text>
              <Ionicons name="trending-up" size={18} color="#2E7D32" />
            </View>
            <Text style={s.statValue}>{formatVND(stats?.earnedToday ?? 480000)}</Text>
            <Text style={s.statSub}><Text style={s.statAccent}>{stats?.completedToday ?? 6}</Text> cuốc hoàn tất</Text>
          </View>
          <View style={s.statCard}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={s.statLabel}>Hiệu suất</Text>
              <Ionicons name="star" size={18} color="#F59E0B" />
            </View>
            <Text style={s.statValue}>{stats?.completedTotal ?? 98}%</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
              <Text style={s.statValue2}>{stats?.averageRating?.toFixed(1) ?? "4.9"}</Text>
              <Ionicons name="star" size={14} color="#F59E0B" />
              <Text style={s.statSub}>{stats?.reviewCount ?? 52} đánh giá</Text>
            </View>
          </View>
        </View>

        {/* Incoming order card */}
        {offer ? (
          <View style={s.offerCard}>
            {/* Progress bar */}
            <View style={s.progressBg}>
              <View style={[s.progressFill, { width: `${progressPercent}%` as any }]} />
            </View>
            <View style={s.offerHeader}>
              <View style={s.offerIconBox}>
                <Ionicons name="warning" size={28} color="#FFF" />
                <View style={s.pingDot} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                  <View style={s.urgentBadge}><Text style={s.urgentBadgeText}>Khẩn cấp</Text></View>
                  <Text style={s.offerCode}>{offer.orderCode}</Text>
                </View>
                <Text style={s.offerSvcName}>{offer.serviceName}</Text>
              </View>
              <View style={s.timerBox}>
                <Text style={s.timerSub}>Hết hạn</Text>
                <Text style={s.timerVal}>{secsLeft}s</Text>
              </View>
            </View>

            {/* Earnings estimate */}
            <View style={s.earningsBox}>
              <View>
                <Text style={s.earningsLabel}>Ước tính thu nhập</Text>
                <Text style={s.earningsAmount}>{formatVND(offer.callOutFee)} + công</Text>
              </View>
              <Text style={s.earningsSub}>Đã gồm 30k phí di chuyển</Text>
            </View>

            {/* Route */}
            <View style={s.routeBox}>
              <Ionicons name="navigate" size={18} color={partnerPalette.accent} />
              <View style={{ flex: 1 }}>
                <Text style={s.routeRound}>Vòng phát {offer.roundNo}</Text>
                <Text style={s.routeAddr} numberOfLines={1}>{offer.addressText}</Text>
                {offer.note && <Text style={s.routeNote}>"{offer.note}"</Text>}
              </View>
            </View>

            {/* Action buttons */}
            <View style={s.offerActions}>
              <TouchableOpacity style={s.declineBtn} onPress={handleDecline}>
                <Text style={s.declineBtnText}>Từ chối</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.acceptBtn, accepting && s.acceptBtnLoading]} onPress={handleAccept} disabled={accepting}>
                {accepting
                  ? <Text style={s.acceptBtnText}>Đang kết nối...</Text>
                  : <><Ionicons name="flash" size={22} color="#FFF" /><Text style={s.acceptBtnText}>Nhận Đơn Ngay</Text></>
                }
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={s.waitingCard}>
            <Ionicons name="notifications-off-outline" size={36} color="#BDBDBD" />
            <Text style={s.waitingTitle}>{isReady ? "Đang chờ đơn mới…" : "Bạn đang tạm nghỉ"}</Text>
            <Text style={s.waitingSub}>{isReady ? "Khi khách gần bạn đặt cứu hộ, đơn sẽ hiện ở đây." : 'Bật "Sẵn sàng" ở góc trên để nhận đơn.'}</Text>
          </View>
        )}

        {/* Heatmap placeholder */}
        <View style={s.heatCard}>
          <View style={s.heatHeader}>
            <View style={s.heatDot} />
            <Text style={s.heatTitle}>Bản đồ nhu cầu khu vực Q.1</Text>
            <Text style={s.heatBadge}>Nhu cầu cao</Text>
          </View>
          <View style={s.heatMap}>
            <Ionicons name="map" size={40} color="#90CAF9" />
            <Text style={s.heatMapText}>14 sự cố đang chờ điều phối • Bán kính 2.5 km</Text>
          </View>
        </View>

        {/* Tool checklist */}
        <View style={s.toolCard}>
          <View style={s.toolHeader}>
            <Ionicons name="build" size={18} color={partnerPalette.accent} />
            <Text style={s.toolTitle}>Dụng cụ khuyến nghị cho ca trực</Text>
            <Text style={s.toolStatus}>4/4 Sẵn sàng</Text>
          </View>
          <View style={s.toolGrid}>
            {[
              { name: "Vá nấm & Cao su", sub: "Đầy đủ 12 nút" },
              { name: "Bơm lốp pin mini", sub: "Pin 95%" },
              { name: "Bộ kích ắc quy", sub: "12.6V chuẩn" },
              { name: "Áo phản quang", sub: "Cứu hộ đêm" },
            ].map((t) => (
              <View key={t.name} style={s.toolItem}>
                <View style={s.toolCheck}><Ionicons name="checkmark" size={14} color="#FFF" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.toolName} numberOfLines={1}>{t.name}</Text>
                  <Text style={s.toolSub}>{t.sub}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Bottom nav */}
      <PartnerBottomNav active="home" />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8FAFC" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#FFF", borderBottomWidth: 1, borderBottomColor: "#F0F0F0" },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: partnerPalette.soft, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700", color: "#212121" },
  role: { fontSize: 11, color: "#757575" },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  readyBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F5F5F5", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  readyBtnOn: { backgroundColor: "#E8F5E9" },
  readyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#9E9E9E" },
  readyDotOn: { backgroundColor: "#2E7D32" },
  readyText: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  readyTextOn: { color: "#2E7D32" },
  logoutBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, paddingBottom: 80, gap: 14 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFEBEE", borderRadius: 10, padding: 10 },
  errorText: { fontSize: 13, color: "#E53935" },
  statsRow: { flexDirection: "row", gap: 10 },
  statCard: { flex: 1, backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: "#E0E0E0" },
  statLabel: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  statValue: { fontSize: 18, fontWeight: "800", color: partnerPalette.accent },
  statValue2: { fontSize: 18, fontWeight: "800", color: "#212121" },
  statAccent: { fontSize: 14, fontWeight: "700", color: "#212121" },
  statSub: { fontSize: 12, color: "#757575" },
  offerCard: { backgroundColor: "#FFF", borderRadius: 16, padding: 14, gap: 12, borderWidth: 1.5, borderColor: partnerPalette.accent, shadowColor: partnerPalette.accent, shadowOpacity: 0.15, shadowRadius: 10, elevation: 4 },
  progressBg: { height: 6, backgroundColor: "#E0E0E0", borderRadius: 3, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: partnerPalette.accent, borderRadius: 3 },
  offerHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  offerIconBox: { width: 52, height: 52, borderRadius: 14, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  pingDot: { position: "absolute", top: -4, right: -4, width: 14, height: 14, borderRadius: 7, backgroundColor: "#E53935" },
  urgentBadge: { backgroundColor: "#FFEBEE", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  urgentBadgeText: { fontSize: 10, fontWeight: "700", color: "#E53935", textTransform: "uppercase" },
  offerCode: { fontSize: 11, color: "#757575", fontWeight: "700" },
  offerSvcName: { fontSize: 17, fontWeight: "700", color: "#212121" },
  timerBox: { backgroundColor: "#F5F5F5", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center" },
  timerSub: { fontSize: 9, color: "#9E9E9E", textTransform: "uppercase" },
  timerVal: { fontSize: 22, fontWeight: "800", color: partnerPalette.accent },
  earningsBox: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  earningsLabel: { fontSize: 12, color: "#757575" },
  earningsAmount: { fontSize: 20, fontWeight: "800", color: partnerPalette.accent },
  earningsSub: { fontSize: 11, color: "#2E7D32", fontWeight: "600" },
  routeBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  routeRound: { fontSize: 13, fontWeight: "700", color: "#212121" },
  routeAddr: { fontSize: 13, color: "#424242", marginTop: 2 },
  routeNote: { fontSize: 12, color: "#757575", fontStyle: "italic", marginTop: 4 },
  offerActions: { flexDirection: "row", gap: 10 },
  declineBtn: { height: 56, paddingHorizontal: 16, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  declineBtnText: { fontSize: 14, fontWeight: "700", color: "#212121" },
  acceptBtn: { flex: 1, height: 56, backgroundColor: partnerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, shadowColor: partnerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  acceptBtnLoading: { backgroundColor: "#60A5FA" },
  acceptBtnText: { fontSize: 15, fontWeight: "700", color: "#FFF" },
  waitingCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 24, alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#E0E0E0" },
  waitingTitle: { fontSize: 18, fontWeight: "700", color: "#212121" },
  waitingSub: { fontSize: 13, color: "#757575", textAlign: "center" },
  heatCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: "#E0E0E0" },
  heatHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  heatDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#E53935" },
  heatTitle: { flex: 1, fontSize: 14, fontWeight: "700", color: "#212121" },
  heatBadge: { fontSize: 12, color: partnerPalette.accent, fontWeight: "700" },
  heatMap: { height: 120, backgroundColor: partnerPalette.soft, borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 8 },
  heatMapText: { fontSize: 12, color: partnerPalette.accent, fontWeight: "600", textAlign: "center" },
  toolCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: "#E0E0E0" },
  toolHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  toolTitle: { flex: 1, fontSize: 14, fontWeight: "700", color: "#212121" },
  toolStatus: { fontSize: 11, color: "#9E9E9E" },
  toolGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  toolItem: { width: "47%", flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 10, padding: 10 },
  toolCheck: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#2E7D32", alignItems: "center", justifyContent: "center" },
  toolName: { fontSize: 13, fontWeight: "700", color: "#212121" },
  toolSub: { fontSize: 11, color: "#757575" },
});
