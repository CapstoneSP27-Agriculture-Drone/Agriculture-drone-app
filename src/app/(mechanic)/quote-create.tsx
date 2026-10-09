/**
 * MechanicQuoteCreateScreen — Native
 * Port: <input type="checkbox"> → TouchableOpacity + Ionicons,
 *       <input> → TextInput, Alert.alert thay confirmDialog.
 */
import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { formatVND } from "../../domain/money";
import { sendQuote, completeOrder } from "../../api/partner";
import { SERVICES } from "../../constants/data";
import { QuoteLineInput } from "../../api/partner";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const partnerPalette = AuthPalettes.partner;

type Group = "fixed" | "parts" | "extra";
type Line = { id: string; name: string; price: number; checked: boolean; required: boolean; type: QuoteLineInput["itemType"]; group: Group };

const DEMO_LINES: Line[] = [
  { id: "callout", name: "Phí xuất phát cứu hộ cố định", price: 30000, checked: true, required: true, type: "SURCHARGE", group: "fixed" },
  { id: "labor", name: "Tiền công rút đinh & kiểm tra", price: 40000, checked: true, required: true, type: "LABOR", group: "fixed" },
  { id: "patch", name: "Miếng vá nấm cao su Japan Tech", price: 50000, checked: true, required: false, type: "PART", group: "parts" },
  { id: "night", name: "Phụ phí an toàn ban đêm", price: 20000, checked: true, required: false, type: "SURCHARGE", group: "extra" },
  { id: "promo", name: "Ưu đãi Fix&Go chào bạn mới", price: -20000, checked: true, required: false, type: "DISCOUNT", group: "extra" },
];

const GROUP_META = {
  fixed: { title: "Phí cố định", icon: "shield-checkmark" },
  parts: { title: "Linh kiện phụ tùng", icon: "build" },
  extra: { title: "Phụ phí & ưu đãi", icon: "ellipsis-horizontal-circle" },
} as const;

export default function QuoteCreateScreen() {
  const layout = useResponsiveLayout();
  const { activeOrder: currentJob } = useAuth();
  const live = currentJob;
  const [items, setItems] = useState<Line[]>(DEMO_LINES);
  const [diagnosis, setDiagnosis] = useState("Thủng lốp do đinh tán 3cm • Cần vá nấm chịu lực");
  const [isSent, setIsSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const approved = live ? live.status === "IN_PROGRESS" : false;
  const waiting = live ? ["WAITING_FOR_APPROVAL", "ADDITIONAL_QUOTE"].includes(live.status) : false;
  const editable = !isSent;
  const totalPrice = items.reduce((s, it) => (it.checked ? s + it.price : s), 0);

  const toggle = (id: string) => {
    if (!editable) return;
    setItems((p) => p.map((it) => (it.id === id && !it.required ? { ...it, checked: !it.checked } : it)));
  };

  const handleSend = async () => {
    setSending(true);
    setError(null);
    const lines: QuoteLineInput[] = items.filter((it) => it.checked && it.id !== "callout").map((it) => ({
      itemType: it.type,
      description: it.name,
      quantity: 1,
      unitPrice: Math.abs(it.price),
    }));
    try {
      if (live) await sendQuote(live.id, lines);
      setIsSent(true);
      Toast.show({ type: "success", text1: "Đã gửi báo giá!", text2: "Chờ khách duyệt trên điện thoại…" });
    } catch (e: any) {
      setError(e.message ?? "Không gửi được báo giá.");
    } finally {
      setSending(false);
    }
  };

  const handleComplete = async () => {
    setCompleting(true);
    setError(null);
    try {
      if (live) await completeOrder(live.id);
      router.replace("/(mechanic)/dashboard");
    } catch (e: any) {
      setError(e.message ?? "Không hoàn tất được.");
      setCompleting(false);
    }
  };

  const renderGroup = (group: Group) => {
    const groupItems = items.filter((it) => it.group === group);
    if (groupItems.length === 0) return null;
    const meta = GROUP_META[group];
    const subtotal = groupItems.reduce((s, it) => (it.checked ? s + it.price : s), 0);
    return (
      <View style={s.group} key={group}>
        <View style={s.groupHeader}>
          <Ionicons name={meta.icon as any} size={16} color={partnerPalette.accent} />
          <Text style={s.groupTitle}>{meta.title}</Text>
          <Text style={s.groupSubtotal}>{subtotal < 0 ? `-${formatVND(Math.abs(subtotal))}` : formatVND(subtotal)}</Text>
        </View>
        {groupItems.map((it) => (
          <TouchableOpacity key={it.id} style={[s.lineRow, !it.checked && s.lineUnchecked]} onPress={() => toggle(it.id)} activeOpacity={it.required ? 1 : 0.7}>
            <View style={[s.checkbox, it.checked && s.checkboxOn]}>
              {it.checked && <Ionicons name="checkmark" size={12} color="#FFF" />}
            </View>
            <Text style={s.lineName}>{it.name}</Text>
            <Text style={[s.linePrice, it.price < 0 && s.linePriceDiscount]}>
              {it.price < 0 ? `-${formatVND(Math.abs(it.price))}` : formatVND(it.price)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.safe}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#212121" />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerSub}>Biên bản giám định</Text>
          <Text style={s.headerTitle}>Tạo Báo Giá Minh Bạch</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Customer */}
        <View style={s.custCard}>
          <View style={{ flex: 1 }}>
            <Text style={s.custLabel}>Khách hàng gặp nạn:</Text>
            <Text style={s.custName}>{live?.contactName ?? "Trần Thị Mai Lan"} ({live?.contactPhone ?? live?.orderCode ?? "0908 123 456"})</Text>
            <Text style={s.custSub}>Honda Vision • Biển số: 59-P1 888.88</Text>
          </View>
          <View style={s.custCheck}><Text style={s.custCheckText}>✓</Text></View>
        </View>

        {/* Diagnosis */}
        <View style={s.diagCard}>
          <Text style={s.diagLabel}>Chẩn đoán thực tế tại hiện trường:</Text>
          <View style={s.diagInput}>
            <TextInput
              style={s.diagText}
              value={diagnosis}
              onChangeText={setDiagnosis}
              multiline
              editable={editable}
              placeholder="Mô tả sự cố..."
              placeholderTextColor="#9E9E9E"
            />
          </View>
          <Text style={s.diagNote}>Nội dung này hiển thị trực tiếp lên điện thoại khách để khách duyệt minh bạch.</Text>
        </View>

        {/* Fee breakdown */}
        <View style={s.breakCard}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <Text style={s.breakTitle}>Bảng kê chi phí</Text>
            <Text style={s.breakHint}>{editable ? "Bấm để chọn/bỏ" : "Đã gửi — không sửa"}</Text>
          </View>
          {(["fixed", "parts", "extra"] as Group[]).map(renderGroup)}
          {/* Total */}
          <View style={s.totalBox}>
            <View>
              <Text style={s.totalLabel}>Tổng báo giá gửi khách</Text>
              <Text style={s.totalSub}>Đúng giá niêm yết hệ thống Fix&Go</Text>
            </View>
            <Text style={s.totalAmount}>{formatVND(totalPrice)}</Text>
          </View>
        </View>

        {/* Action buttons */}
        {error && <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View>}

        {editable ? (
          <TouchableOpacity style={[s.sendBtn, sending && s.sendBtnLoading]} onPress={handleSend} disabled={sending}>
            {sending ? <ActivityIndicator color="#FFF" />
              : <><Ionicons name="send" size={20} color="#FFF" /><Text style={s.sendBtnText}>GỬI BÁO GIÁ CHO KHÁCH DUYỆT ({totalPrice.toLocaleString("vi-VN")} ₫)</Text></>
            }
          </TouchableOpacity>
        ) : (
          <View style={{ gap: 10 }}>
            {approved || !live ? (
              <View style={s.approvedBanner}>
                <Ionicons name="checkmark-circle" size={20} color="#2E7D32" />
                <Text style={s.approvedText}>Khách đã chấp thuận báo giá {live?.quote?.totalAmount ? formatVND(live.quote?.totalAmount ?? 0) : "120.000 ₫"} trên ứng dụng!</Text>
              </View>
            ) : (
              <View style={s.waitingBanner}>
                <ActivityIndicator size="small" color={partnerPalette.accent} />
                <Text style={s.waitingText}>Đã gửi báo giá — đang chờ khách duyệt trên điện thoại…</Text>
              </View>
            )}
            <TouchableOpacity
              style={[s.completeBtn, (completing || (live && !approved)) && s.completeBtnDisabled]}
              onPress={handleComplete}
              disabled={completing || (live !== null && !approved)}
            >
              {completing
                ? <ActivityIndicator color="#FFF" />
                : <><Ionicons name="checkmark-circle" size={22} color="#FFF" /><Text style={s.completeBtnText}>HOÀN TẤT SỬA CHỮA & THU TIỀN</Text></>
              }
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8F9FA" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#FFF", borderBottomWidth: 1, borderBottomColor: "#F0F0F0" },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#F5F5F5", alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, paddingHorizontal: 8, alignItems: "center" },
  headerSub: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  headerTitle: { fontSize: 16, fontWeight: "700", color: "#212121" },
  scroll: { padding: 16, gap: 14, paddingBottom: 24 },
  custCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FFF", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#E0E0E0" },
  custLabel: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  custName: { fontSize: 14, fontWeight: "700", color: "#212121", marginTop: 2 },
  custSub: { fontSize: 12, color: "#757575", marginTop: 2 },
  custCheck: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#E8F5E9", alignItems: "center", justifyContent: "center" },
  custCheckText: { fontSize: 18, color: "#2E7D32", fontWeight: "700" },
  diagCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: "#E0E0E0" },
  diagLabel: { fontSize: 13, fontWeight: "700", color: "#212121" },
  diagInput: { backgroundColor: "#F5F5F5", borderRadius: 10, padding: 10 },
  diagText: { fontSize: 13, color: "#212121", minHeight: 50, textAlignVertical: "top" },
  diagNote: { fontSize: 11, color: "#757575" },
  breakCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#E0E0E0", gap: 6 },
  breakTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
  breakHint: { fontSize: 11, color: "#757575" },
  group: { borderWidth: 1, borderColor: "#E0E0E0", borderRadius: 12, overflow: "hidden", marginTop: 6 },
  groupHeader: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F5F5F5", paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#E0E0E0" },
  groupTitle: { flex: 1, fontSize: 13, fontWeight: "700", color: "#212121" },
  groupSubtotal: { fontSize: 13, fontWeight: "700", color: "#212121" },
  lineRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#FFF", borderTopWidth: 1, borderTopColor: "#F0F0F0" },
  lineUnchecked: { opacity: 0.5 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: "#9E9E9E", alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: partnerPalette.accent, borderColor: partnerPalette.accent },
  lineName: { flex: 1, fontSize: 13, color: "#212121" },
  linePrice: { fontSize: 13, fontWeight: "700", color: "#212121" },
  linePriceDiscount: { color: "#2E7D32" },
  totalBox: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, padding: 14, marginTop: 8 },
  totalLabel: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  totalSub: { fontSize: 11, color: "#2E7D32" },
  totalAmount: { fontSize: 24, fontWeight: "800", color: partnerPalette.accent },
  errorBox: { backgroundColor: "#FFEBEE", borderRadius: 10, padding: 12 },
  errorText: { fontSize: 13, color: "#E53935" },
  sendBtn: { height: 56, backgroundColor: partnerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: partnerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  sendBtnLoading: { backgroundColor: "#60A5FA" },
  sendBtnText: { fontSize: 13, fontWeight: "700", color: "#FFF", flex: 1, textAlign: "center" },
  approvedBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(46,125,50,0.1)", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "rgba(46,125,50,0.3)" },
  approvedText: { flex: 1, fontSize: 13, color: "#2E7D32", fontWeight: "600" },
  waitingBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  waitingText: { flex: 1, fontSize: 13, color: "#424242" },
  completeBtn: { minHeight: 56, padding: 12, backgroundColor: "#2E7D32", borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: "#2E7D32", shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  completeBtnDisabled: { backgroundColor: "#BDBDBD", shadowOpacity: 0, elevation: 0 },
  completeBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: "700", color: "#FFF" },
});
