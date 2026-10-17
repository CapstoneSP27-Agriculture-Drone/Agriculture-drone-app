/**
 * MechanicDashboardScreen — Native
 * Dữ liệu thật từ /partner/dashboard (hồ sơ, lời mời, đơn đang làm, thống kê), tự làm mới mỗi 3 giây.
 */
import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Alert } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { formatVND } from "../../domain/money";
import { PARTNER_ORDER_STATUS_LABEL } from "../../domain/status";
import { getOrder, Order } from "../../api/orders";
import { acceptOffer, declineOffer, devApproveMyKyc, getPartnerMe, Offer, startChecking, updatePresence } from "../../api/partner";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";
import { currentPartnerPosition, PARTNER_GPS_ENABLED, usePartnerLocationPing } from "../../hooks/use-partner-location";
import { usePartnerPolling } from "../../hooks/use-partner-polling";
import PartnerBottomNav from "../../components/PartnerBottomNav";

const partnerPalette = AuthPalettes.partner;
const OFFER_WINDOW_SECS = 90;

export default function MechanicDashboardScreen() {
  const layout = useResponsiveLayout();
  const { profile, user, stats, offers, jobs, partnerError, refreshPartner, setActiveOrder, handleLogout: logout } = useAuth();
  const [accepting, setAccepting] = useState(false);
  const [togglingReady, setTogglingReady] = useState(false);
  const [approvingKyc, setApprovingKyc] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  usePartnerPolling();
  usePartnerLocationPing(profile?.availability === "ONLINE" && profile.verificationStatus === "APPROVED");

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Lần đầu vào: nếu hồ sơ đã được duyệt mà đang OFFLINE thì bật ONLINE (giữ vị trí đã đăng ký).
  useEffect(() => {
    let cancelled = false;
    getPartnerMe()
      .then(async (p) => {
        if (!cancelled && p.verificationStatus === "APPROVED" && p.availability === "OFFLINE") {
          // GPS that neu co (EXPO_PUBLIC_PARTNER_GPS=off de test 1 may); khong co thi giu vi tri da luu.
          const pos = await currentPartnerPosition();
          await updatePresence("ONLINE", pos?.lat, pos?.lng);
          await refreshPartner();
        }
      })
      .catch(() => { /* hiển thị lỗi ở partnerError */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const offer: Offer | null = offers[0] ?? null;
  const secsLeft = offer?.expiresAt ? Math.max(0, Math.round((new Date(offer.expiresAt).getTime() - now) / 1000)) : 0;
  const progressPercent = Math.min(100, (secsLeft / OFFER_WINDOW_SECS) * 100);
  const isReady = profile?.availability === "ONLINE";
  const displayName = profile?.fullName ?? user?.fullName ?? "Đối tác Fix&Go";
  const partnerLabel = profile?.partnerType === "SHOP" ? "Chủ tiệm sửa xe" : profile?.partnerType === "SHOP_STAFF" ? "Nhân viên tiệm" : "Thợ cá nhân Fix&Go";

  const openOrder = async (order: Order) => {
    setActiveOrder(order);
    if (order.status === "ASSIGNED") {
      router.push("/(mechanic)/navigation");
      return;
    }
    if (order.status === "ARRIVED") {
      setActiveOrder(await startChecking(order.id));
    }
    router.push("/(mechanic)/quote-create");
  };

  const handleAccept = async () => {
    setAccepting(true);
    setLiveError(null);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try {
      // Moc tinh phi di chuyen = vi tri tho luc bam nhan: GPS that neu co, neu khong BE dung vi tri da luu.
      const pos = await currentPartnerPosition();
      const accepted = await acceptOffer(offer.assignmentId, pos ?? undefined);
      await openOrder(await getOrder(accepted.orderId));
      void refreshPartner();
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : "Không nhận được đơn.");
    } finally {
      setAccepting(false);
    }
  };

  const handleDecline = async () => {
    if (!offer) return;
    try {
      await declineOffer(offer.assignmentId, "Đang bận");
      await refreshPartner();
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : "Không từ chối được.");
    }
    // Demo
    setTimeout(() => { setAccepting(false); router.push("/(mechanic)/navigation"); }, 800);
  };

  const handleOpenJob = async (job: Offer) => {
    try {
      await openOrder(await getOrder(job.orderId));
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : "Không mở được đơn.");
    }
  };

  const handleToggleReady = async () => {
    if (togglingReady) return;
    setTogglingReady(true);
    setLiveError(null);
    try {
      const pos = isReady ? null : await currentPartnerPosition();
      await updatePresence(isReady ? "OFFLINE" : "ONLINE", pos?.lat, pos?.lng);
      await refreshPartner();
      if (!isReady && PARTNER_GPS_ENABLED && !pos) {
        Toast.show({ type: "info", text1: "Chưa lấy được vị trí", text2: "Hãy bật định vị để nhận đơn gần bạn." });
      }
      Toast.show({ type: "info", text1: isReady ? "Tạm nghỉ — không nhận đơn mới" : "Bạn đang sẵn sàng nhận đơn" });
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : "Không đổi được trạng thái.");
    } finally {
      setTogglingReady(false);
    }
  };

  const handleQuickApproveKyc = async () => {
    if (approvingKyc) return;
    setApprovingKyc(true);
    setLiveError(null);
    try {
      await devApproveMyKyc();
      const pos = await currentPartnerPosition();
      await updatePresence("ONLINE", pos?.lat, pos?.lng);
      await refreshPartner();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({ type: "success", text1: "Đã duyệt KYC thành công!", text2: "Tài khoản thợ đã sẵn sàng nhận đơn ngay." });
    } catch (e: unknown) {
      setLiveError(e instanceof Error ? e.message : "Không duyệt nhanh được KYC.");
    } finally {
      setApprovingKyc(false);
    }
  };

  const errorMessage = liveError ?? partnerError;
  const isKycUnapproved = !!profile && profile.verificationStatus !== "APPROVED";
  // Chua du giay to (tho vua vao tiem qua loi moi) hoac ho so bi tu choi: cho nop / nop lai.
  const needsDocuments = isKycUnapproved && (profile.verificationStatus === "REJECTED" || (profile.documents?.length ?? 0) < 3);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* Header */}
      <View style={[s.header, layout.contentStyle, { paddingHorizontal: layout.gutter }, layout.isCompact && { flexWrap: 'wrap', gap: 12 }]}>
        <View style={s.headerLeft}>
          <View style={s.logoBox}><Ionicons name="construct" size={18} color={partnerPalette.accent} /></View>
          <View>
            <Text style={s.name}>{displayName}</Text>
            <Text style={s.role}>{partnerLabel}</Text>
          </View>
        </View>
        <View style={s.headerRight}>
          <TouchableOpacity style={[s.readyBtn, isReady && s.readyBtnOn]} onPress={handleToggleReady} disabled={togglingReady}>
            <View style={[s.readyDot, isReady && s.readyDotOn]} />
            <Text style={[s.readyText, isReady && s.readyTextOn]}>{isReady ? "Sẵn sàng" : "Tạm nghỉ"}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Đăng xuất" style={s.logoutBtn} onPress={() => Alert.alert("Đăng xuất?", "", [{ text: "Hủy", style: "cancel" }, { text: "OK", onPress: () => logout() }])}>
            <Ionicons name="log-out-outline" size={20} color="#FFF" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!!errorMessage && (
          <View style={s.errorBox}><Ionicons name="alert-circle" size={18} color="#C62828" /><Text style={s.errorText}>{errorMessage}</Text></View>
        )}
        {isKycUnapproved && (
          <View style={s.kycPendingCard}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="time-outline" size={20} color="#B54708" />
              <Text style={s.kycPendingTitle}>
                {profile?.verificationStatus === "REJECTED" ? "Hồ sơ KYC chưa đạt" : "Hồ sơ KYC đang chờ duyệt"}
              </Text>
            </View>
            <Text style={s.kycPendingSub}>
              Tài khoản cần được duyệt KYC trước khi bật trạng thái Sẵn sàng nhận đơn. Bạn có thể bấm nút bên dưới để duyệt tức thì khi đang test/demo:
            </Text>
            <TouchableOpacity style={s.quickApproveBtn} onPress={handleQuickApproveKyc} disabled={approvingKyc} activeOpacity={0.85}>
              <Ionicons name="flash" size={18} color="#FFF" />
              <Text style={s.docsBtnText}>{approvingKyc ? "Đang duyệt KYC..." : "⚡ Tự duyệt nhanh KYC (Chế độ Test)"}</Text>
            </TouchableOpacity>
          </View>
        )}
        {needsDocuments && (
          <TouchableOpacity style={s.docsBtn} onPress={() => router.push("/(mechanic)/documents")} accessibilityRole="button" activeOpacity={0.85}>
            <Ionicons name="cloud-upload-outline" size={20} color="#FFF" />
            <Text style={s.docsBtnText}>{profile?.verificationStatus === "REJECTED" ? "Gửi lại giấy tờ" : "Bổ sung giấy tờ"}</Text>
          </TouchableOpacity>
        )}

        {/* Đơn đang thực hiện */}
        {jobs.length > 0 && (
          <View style={s.jobsCard}>
            <Text style={s.jobsTitle}>Đơn đang thực hiện</Text>
            {jobs.map((job) => (
              <TouchableOpacity key={job.assignmentId} style={s.jobRow} onPress={() => handleOpenJob(job)} activeOpacity={0.8}>
                <View style={{ flex: 1 }}>
                  <Text style={s.jobName}>{job.serviceName}</Text>
                  <Text style={s.jobMeta}>{job.orderCode}</Text>
                  <Text style={s.jobMeta} numberOfLines={1}>{job.addressText}</Text>
                </View>
                <Text style={s.jobStatus}>{PARTNER_ORDER_STATUS_LABEL[job.orderStatus] ?? job.orderStatus}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Stats */}
        <View style={[s.statsRow, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={s.statCard}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={s.statLabel}>Hôm nay</Text>
              <Ionicons name="trending-up" size={18} color="#2E7D32" />
            </View>
            <Text style={s.statValue}>{formatVND(stats?.earnedToday ?? 0)}</Text>
            <Text style={s.statSub}><Text style={s.statAccent}>{stats?.completedToday ?? 0}</Text> cuốc hoàn tất</Text>
          </View>
          <View style={s.statCard}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={s.statLabel}>Từ trước đến nay</Text>
              <Ionicons name="star" size={18} color="#F59E0B" />
            </View>
            <Text style={s.statValue}>{stats?.completedTotal ?? 0}<Text style={s.statSub}> cuốc</Text></Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
              <Text style={s.statValue2}>{stats?.averageRating != null ? stats.averageRating.toFixed(1) : "—"}</Text>
              <Ionicons name="star" size={14} color="#F59E0B" />
              <Text style={s.statSub}>{stats?.reviewCount ?? 0} đánh giá</Text>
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
            </View>

            {/* Route */}
            <View style={s.routeBox}>
              <Ionicons name="navigate" size={18} color={partnerPalette.accent} />
              <View style={{ flex: 1 }}>
                <Text style={s.routeRound}>Vòng phát {offer.roundNo}</Text>
                <Text style={s.routeAddr} numberOfLines={2}>{offer.addressText}</Text>
                {!!offer.note && <Text style={s.routeNote}>"{offer.note}"</Text>}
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
      </ScrollView>

      {/* Bottom nav */}
      <PartnerBottomNav active="home" />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  kycPendingCard: { backgroundColor: "#FFFAEB", borderRadius: 16, padding: 14, gap: 8, borderWidth: 1.5, borderColor: "#FEC84B" },
  kycPendingTitle: { fontSize: 15, fontWeight: "800", color: "#B54708" },
  kycPendingSub: { fontSize: 13, color: "#7A2E0E", lineHeight: 19 },
  quickApproveBtn: { minHeight: 46, borderRadius: 12, backgroundColor: "#157347", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4 },
  docsBtn: { minHeight: 48, borderRadius: 14, backgroundColor: partnerPalette.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  docsBtnText: { color: "#FFF", fontSize: 14, fontWeight: "800" },
  safe: { flex: 1, backgroundColor: "#F8FAFC" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#FFF", borderBottomWidth: 1, borderBottomColor: "#F0F0F0" },
  headerLeft: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: partnerPalette.soft, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700", color: "#212121" },
  role: { fontSize: 12, color: "#5F6B7A" },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  readyBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F5F5F5", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  readyBtnOn: { backgroundColor: "#E8F5E9" },
  readyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#9E9E9E" },
  readyDotOn: { backgroundColor: "#2E7D32" },
  readyText: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  readyTextOn: { color: "#2E7D32" },
  logoutBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, paddingBottom: 24, gap: 14 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFEBEE", borderRadius: 10, padding: 10 },
  errorText: { fontSize: 13, color: "#C62828" },
  statsRow: { flexDirection: "row", gap: 10 },
  statCard: { flex: 1, backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: "#E0E0E0" },
  statLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  statValue: { fontSize: 18, fontWeight: "800", color: partnerPalette.accent },
  statValue2: { fontSize: 18, fontWeight: "800", color: "#212121" },
  statAccent: { fontSize: 14, fontWeight: "700", color: "#212121" },
  statSub: { fontSize: 12, color: "#5F6B7A" },
  offerCard: { backgroundColor: "#FFF", borderRadius: 16, padding: 14, gap: 12, borderWidth: 1.5, borderColor: partnerPalette.accent, shadowColor: partnerPalette.accent, shadowOpacity: 0.15, shadowRadius: 10, elevation: 4 },
  progressBg: { height: 6, backgroundColor: "#E0E0E0", borderRadius: 3, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: partnerPalette.accent, borderRadius: 3 },
  offerHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  offerIconBox: { width: 52, height: 52, borderRadius: 14, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  pingDot: { position: "absolute", top: -4, right: -4, width: 14, height: 14, borderRadius: 7, backgroundColor: "#E53935" },
  urgentBadge: { backgroundColor: "#FFEBEE", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  urgentBadgeText: { fontSize: 12, fontWeight: "700", color: "#C62828", textTransform: "uppercase" },
  offerCode: { fontSize: 12, color: "#5F6B7A", fontWeight: "700" },
  offerSvcName: { fontSize: 17, fontWeight: "700", color: "#212121" },
  timerBox: { backgroundColor: "#F5F5F5", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center" },
  timerSub: { fontSize: 12, color: "#5F6B7A", textTransform: "uppercase" },
  timerVal: { fontSize: 22, fontWeight: "800", color: partnerPalette.accent },
  earningsBox: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  earningsLabel: { fontSize: 12, color: "#5F6B7A" },
  earningsAmount: { fontSize: 20, fontWeight: "800", color: partnerPalette.accent },
  routeBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  routeRound: { fontSize: 13, fontWeight: "700", color: "#212121" },
  routeAddr: { fontSize: 13, color: "#424242", marginTop: 2 },
  routeNote: { fontSize: 12, color: "#5F6B7A", fontStyle: "italic", marginTop: 4 },
  offerActions: { flexDirection: "row", gap: 10 },
  declineBtn: { height: 56, paddingHorizontal: 16, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  declineBtnText: { fontSize: 14, fontWeight: "700", color: "#212121" },
  acceptBtn: { flex: 1, height: 56, backgroundColor: partnerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, shadowColor: partnerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  acceptBtnLoading: { backgroundColor: "#60A5FA" },
  acceptBtnText: { fontSize: 15, fontWeight: "700", color: "#FFF" },
  jobsCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: "#E0E0E0" },
  jobsTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
  jobRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  jobName: { fontSize: 14, fontWeight: "700", color: "#212121" },
  jobMeta: { fontSize: 12, color: "#5F6B7A" },
  jobStatus: { fontSize: 12, fontWeight: "700", color: "#2E7D32", backgroundColor: "#E8F5E9", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  waitingCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 24, alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#E0E0E0" },
  waitingTitle: { fontSize: 18, fontWeight: "700", color: "#212121" },
  waitingSub: { fontSize: 13, color: "#5F6B7A", textAlign: "center" },
});
