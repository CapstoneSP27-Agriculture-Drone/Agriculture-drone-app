/**
 * CustomerQuoteReviewScreen — Native
 * Port: confirmDialog → Alert.alert, formatVND giữ nguyên.
 */
import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, ActivityIndicator, Image } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { DEFAULT_MECHANIC } from "../../constants/data";
import { confirmOrder, cancelOrder } from "../../api/orders";
import { formatVND } from "../../domain/money";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

interface LineItem { num: number; name: string; sub: string; amount: string; isDiscount?: boolean }
const DEMO_LINES: LineItem[] = [
  { num: 1, name: "Phí xuất phát cứu hộ", sub: "Điều phối & di chuyển tận nơi", amount: "30.000 đ" },
  { num: 2, name: "Tiền công kiểm tra & sửa chữa", sub: "Rút đinh, làm sạch & bơm áp suất", amount: "40.000 đ" },
  { num: 3, name: "Miếng vá nấm chịu lực cao cấp", sub: "Chống rò rỉ áp suất lốp (Japan Tech)", amount: "50.000 đ" },
  { num: 4, name: "Phụ phí cứu hộ ban đêm", sub: "Khung giờ an toàn sau 22:00", amount: "20.000 đ" },
  { num: 5, name: "Mã giảm giá Fix&Go Thành viên mới", sub: "Ưu đãi đồng hành an tâm", amount: "-20.000 đ", isDiscount: true },
];

export default function QuoteReviewScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder, setCurrentOrder } = useAuth();
  const live = currentOrder;
  const quote = live?.quote;
  const total = quote ? quote.totalAmount : 120000;
  const callOutFee = quote ? quote.callOutFeeAmount : 30000;
  const mechanicName = live?.partner?.fullName ?? DEFAULT_MECHANIC.name;

  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async () => {
    setAccepting(true);
    setError(null);
    try {
      if (live) {
        const updated = await confirmOrder(live.id);
        setCurrentOrder(updated);
      }
      setAccepted(true);
      setTimeout(() => router.replace("/(customer)/tracking"), 1000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Không duyệt được báo giá.");
    } finally {
      setAccepting(false);
    }
  };

  const handleDecline = () => {
    Alert.alert(
      "Từ chối báo giá?",
      `Bạn sẽ chỉ thanh toán ${formatVND(callOutFee)} chi phí kiểm tra và di chuyển.`,
      [
        { text: "Giữ lại", style: "cancel" },
        {
          text: "Từ chối", style: "destructive", onPress: async () => {
            if (live) { try { await cancelOrder(live.id, "CUSTOMER_CANCEL"); } catch {} setCurrentOrder(null); }
            router.replace("/(customer)");
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Status chip */}
        <View style={s.chipRow}>
          <View style={s.chip}><View style={s.chipDot} /><Text style={s.chipText}>Đã hoàn tất giám định tại chỗ</Text></View>
          <View style={s.protectRow}><Ionicons name="shield-checkmark" size={14} color="#2E7D32" /><Text style={s.protectText}>Bảo hộ giá 100%</Text></View>
        </View>
        <Text style={s.title}>Báo giá minh bạch</Text>
        <Text style={s.subtitle}>Kiểm tra hoàn tất. Xác nhận bảng kê trước khi thợ sửa chữa.</Text>

        {/* Mechanic card */}
        <View style={s.card}>
          <View style={s.mechRow}>
            <Image source={{ uri: DEFAULT_MECHANIC.avatar }} style={s.avatar} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={s.mechName}>{mechanicName}</Text>
                <View style={s.starBadge}><Ionicons name="star" size={12} color="#F59E0B" /><Text style={s.starText}>4.9</Text></View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name="checkmark-circle" size={14} color={customerPalette.accent} />
                <Text style={s.teamText}>{DEFAULT_MECHANIC.team}</Text>
              </View>
            </View>
          </View>
          <View style={s.diagRow}>
            <Ionicons name="build" size={18} color={customerPalette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.diagLabel}>Chẩn đoán sự cố:</Text>
              <Text style={s.diagText}>Thủng lốp do đinh tán • Cần vá nấm chịu lực chuyên dụng</Text>
            </View>
          </View>
        </View>

        {/* Breakdown */}
        <View style={s.card}>
          <View style={{ flexDirection: "row", flexWrap: 'wrap', gap: 8, justifyContent: "space-between", paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "#E0E0E0", marginBottom: 12 }}>
            <Text style={s.breakdownTitle}>Bảng kê chi tiết</Text>
            <Text style={s.orderCode}>{live?.orderCode ?? "Mã: #FG-8821"}</Text>
          </View>
          {(quote ? [] : DEMO_LINES).map((item, i) => (
            <View key={i} style={[s.lineRow, item.isDiscount && s.lineDiscount]}>
              <View style={s.lineLeft}>
                <View style={s.lineNum}><Text style={s.lineNumText}>{item.num}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.lineName}>{item.name}</Text>
                  <Text style={s.lineSub}>{item.sub}</Text>
                </View>
              </View>
              <Text style={[s.lineAmount, item.isDiscount && s.lineAmountDiscount]}>{item.amount}</Text>
            </View>
          ))}

          <View style={s.totalBox}>
            <View>
              <Text style={s.totalLabel}>Tổng thanh toán (đã gồm VAT)</Text>
              <Text style={s.totalSub}>Không phát sinh bất kỳ chi phí nào</Text>
            </View>
            <Text style={s.totalAmount}>{formatVND(total)}</Text>
          </View>
        </View>

        {/* Warranty */}
        <View style={s.warrantyCard}>
          <View style={s.warrantyIcon}><Ionicons name="shield-checkmark" size={22} color="#2E7D32" /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.warrantyTitle}>Cam kết minh bạch giá chuẩn</Text>
            <Text style={s.warrantyBody}>
              Chỉ thanh toán đúng <Text style={{ fontWeight: "700", color: "#212121" }}>{formatVND(total)}</Text> sau khi xe sửa xong và chạy thử.
              Miễn phí bảo hành vết vá <Text style={{ fontWeight: "700" }}>30 ngày</Text> toàn hệ thống Fix&Go.
            </Text>
          </View>
        </View>

        {/* Actions */}
        {error && <Text style={s.errorText}>{error}</Text>}
        <View style={[s.actionsRow, layout.isCompact && { flexDirection: 'column' }]}>
          <TouchableOpacity style={[s.declineBtn, layout.isCompact && { width: '100%' }]} onPress={handleDecline}>
            <Text style={s.declineBtnTitle}>Từ chối</Text>
            <Text style={s.declineBtnSub}>Phí: {formatVND(callOutFee)}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.acceptBtn, (accepting || accepted) && s.acceptBtnDone]} onPress={handleAccept} disabled={accepting || accepted} activeOpacity={0.85}>
            {accepting ? <ActivityIndicator color="#FFF" />
              : accepted ? <><Ionicons name="checkmark-circle" size={20} color="#FFF" /><Text style={s.acceptBtnText}>Đã xác nhận</Text></>
              : <><Ionicons name="checkmark-circle" size={20} color="#FFF" /><Text style={s.acceptBtnText}>ĐỒNG Ý ({formatVND(total)})</Text></>
            }
          </TouchableOpacity>
        </View>
        <Text style={s.safetyNote}>Sau khi bấm Đồng ý, thợ sẽ tiến hành thi công trong ~10-15 phút.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFF7ED" },
  scroll: { padding: 16, gap: 14 },
  chipRow: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: { maxWidth: '100%', flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(46,125,50,0.1)", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  chipDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#2E7D32" },
  chipText: { flexShrink: 1, fontSize: 11, color: "#2E7D32", fontWeight: "700", textTransform: "uppercase" },
  protectRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  protectText: { fontSize: 12, color: "#2E7D32", fontWeight: "600" },
  title: { fontSize: 26, fontWeight: "800", color: "#212121" },
  subtitle: { fontSize: 13, color: "#757575", lineHeight: 20, marginTop: -8 },
  card: { backgroundColor: "#FFF", borderRadius: 16, padding: 14, gap: 10, shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, elevation: 2, borderWidth: 1, borderColor: "#E0E0E0" },
  mechRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  mechName: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: "#212121" },
  starBadge: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: customerPalette.soft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  starText: { fontSize: 13, fontWeight: "700", color: customerPalette.accent },
  teamText: { fontSize: 12, color: "#757575" },
  diagRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 10, padding: 10 },
  diagLabel: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  diagText: { fontSize: 13, color: "#212121", fontWeight: "600", marginTop: 2 },
  breakdownTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
  orderCode: { fontSize: 11, color: "#757575", fontFamily: "monospace", fontWeight: "700", backgroundColor: "#F5F5F5", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  lineRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 10 },
  lineDiscount: { backgroundColor: "#F5F5F5", borderRadius: 10, padding: 8 },
  lineLeft: { flexDirection: "row", alignItems: "flex-start", gap: 8, flex: 1 },
  lineNum: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#E0E0E0", alignItems: "center", justifyContent: "center", marginTop: 2 },
  lineNumText: { fontSize: 11, fontWeight: "700", color: "#757575" },
  lineName: { fontSize: 13, color: "#212121", fontWeight: "500" },
  lineSub: { fontSize: 11, color: "#9E9E9E" },
  lineAmount: { flexShrink: 1, maxWidth: '40%', textAlign: 'right', fontSize: 14, fontWeight: "700", color: "#212121" },
  lineAmountDiscount: { color: "#2E7D32" },
  totalBox: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, padding: 14 },
  totalLabel: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  totalSub: { fontSize: 12, color: "#9E9E9E", marginTop: 2 },
  totalAmount: { fontSize: 26, fontWeight: "800", color: customerPalette.accent },
  warrantyCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "rgba(46,125,50,0.05)", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "rgba(46,125,50,0.2)" },
  warrantyIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(46,125,50,0.15)", alignItems: "center", justifyContent: "center" },
  warrantyTitle: { fontSize: 14, fontWeight: "700", color: "#2E7D32", marginBottom: 4 },
  warrantyBody: { fontSize: 12, color: "#424242", lineHeight: 18 },
  errorText: { fontSize: 13, color: "#E53935", textAlign: "center", fontWeight: "600" },
  actionsRow: { flexDirection: "row", gap: 10 },
  declineBtn: { width: "32%", minHeight: 56, padding: 10, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 2 },
  declineBtnTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
  declineBtnSub: { fontSize: 11, color: "#9E9E9E" },
  acceptBtn: { flex: 1, minHeight: 56, padding: 12, backgroundColor: customerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, shadowColor: customerPalette.accent, shadowOpacity: 0.35, shadowRadius: 10, elevation: 5 },
  acceptBtnDone: { backgroundColor: "#2E7D32" },
  acceptBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 15, fontWeight: "700", color: "#FFF" },
  safetyNote: { fontSize: 11, color: "#9E9E9E", textAlign: "center" },
});
