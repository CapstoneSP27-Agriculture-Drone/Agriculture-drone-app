/**
 * CustomerCompletedScreen — Native
 * Port: textarea → TextInput multiline; button PDF → Toast thay thu vien PDF.
 */
import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Image, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { DEFAULT_MECHANIC } from "../../constants/data";
import { formatVND } from "../../domain/money";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

const TAGS = [
  { id: "Đến rất nhanh", label: "Đến rất nhanh", icon: "flash" },
  { id: "Giá đúng niêm yết", label: "Giá đúng niêm yết", icon: "pricetag" },
  { id: "Thân thiện", label: "Thân thiện", icon: "happy" },
  { id: "Tay nghề giỏi", label: "Tay nghề giỏi", icon: "construct" },
] as const;

export default function CompletedScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder, setCurrentOrder } = useAuth();
  const order = currentOrder;
  const total = order?.quote?.totalAmount ?? order?.payment?.amount ?? 120000;
  const mechanicName = order?.partner?.fullName ?? DEFAULT_MECHANIC.name;
  const paid = order ? order.payment?.status === "CONFIRMED" : true;

  const [rating, setRating] = useState(5);
  const [tags, setTags] = useState(["Đến rất nhanh", "Giá đúng niêm yết"]);
  const [feedback, setFeedback] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const toggleTag = (id: string) =>
    setTags((p) => (p.includes(id) ? p.filter((t) => t !== id) : [...p, id]));

  const handleSubmit = async () => {
    setSubmitted(true);
    // Gui danh gia len backend (neu co API)
    setTimeout(() => {
      setCurrentOrder(null);
      router.replace("/(customer)");
    }, 1200);
  };

  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Success banner */}
        <View style={s.successCard}>
          <View style={s.checkBadge}><Ionicons name="checkmark-circle" size={36} color="#FFF" /></View>
          <Text style={s.successLabel}>Dịch vụ đã hoàn tất</Text>
          <Text style={s.successTitle}>Cứu hộ thành công!</Text>
          <Text style={s.successSub}>Xe của bạn đã được khắc phục hoàn chỉnh, sẵn sàng tiếp tục hành trình an toàn.</Text>
          <TouchableOpacity style={s.warrantyChip} onPress={() => Toast.show({ type: "info", text1: "Phiếu bảo hành đã lưu vào Hồ sơ" })}>
            <View style={s.warrantyIcon}><Ionicons name="shield-checkmark" size={18} color="#2E7D32" /></View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={s.warrantyTitle}>Bảo hành 30 ngày</Text>
                <View style={s.activeBadge}><Text style={s.activeBadgeText}>Kích hoạt</Text></View>
              </View>
              <Text style={s.warrantyBody}>Phiếu bảo hành điện tử đã lưu vào mục Hồ sơ</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#9E9E9E" />
          </TouchableOpacity>
        </View>

        {/* Receipt */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="receipt" size={20} color={customerPalette.accent} />
              <Text style={s.receiptTitle}>HÓA ĐƠN ĐIỆN TỬ</Text>
            </View>
            <Text style={s.orderCode}>{order?.orderCode ?? "#FG-88294"}</Text>
          </View>
          <View style={s.mechRowSmall}>
            <Image source={{ uri: DEFAULT_MECHANIC.avatar }} style={s.avatarSm} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text style={s.mechName}>{mechanicName}</Text>
                <Ionicons name="checkmark-circle" size={14} color="#2E7D32" />
              </View>
              <Text style={s.mechSub}>Kỹ thuật viên Fix&Go • Đội Cứu Hộ Q.1</Text>
            </View>
            <Text style={s.plate}>59-P1 888.88</Text>
          </View>
          <View style={s.divider} />
          {[
            { label: "Hạng mục khắc phục", value: "Vá nấm lốp không ruột cao cấp" },
            { label: "Thời gian xử lý", value: order?.completedAt ? new Date(order.completedAt).toLocaleString("vi-VN") : "22:45 • 18/10/2024" },
            { label: "Phương thức thanh toán", value: paid ? "Tiền mặt — thợ đã thu" : "Tiền mặt — chờ xác nhận" },
          ].map((r) => (
            <View key={r.label} style={s.receiptRow}>
              <Text style={s.receiptLabel}>{r.label}</Text>
              <Text style={s.receiptValue}>{r.value}</Text>
            </View>
          ))}
          <View style={s.totalBox}>
            <View>
              <Text style={s.totalLabel}>Tổng cước phí niêm yết</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name="shield" size={12} color="#2E7D32" />
                <Text style={s.totalSub}>Không phụ phí đêm</Text>
              </View>
            </View>
            <Text style={s.totalAmount}>{formatVND(total)}</Text>
          </View>
        </View>

        {/* Rating */}
        <View style={s.card}>
          <Text style={s.ratingHeadline}>Bạn thấy dịch vụ của {mechanicName} thế nào?</Text>
          <Text style={s.ratingSub}>Góp ý của bạn giúp cải thiện an toàn cho cả cộng đồng tài xế.</Text>

          {/* Stars */}
          <View style={s.starsRow}>
            {[1, 2, 3, 4, 5].map((v) => (
              <TouchableOpacity key={v} onPress={() => setRating(v)} activeOpacity={0.7}>
                <Ionicons name={v <= rating ? "star" : "star-outline"} size={38} color="#F59E0B" />
              </TouchableOpacity>
            ))}
          </View>

          {/* Tags */}
          <Text style={s.tagsLabel}>Điểm cộng nổi bật:</Text>
          <View style={s.tagsRow}>
            {TAGS.map((t) => {
              const on = tags.includes(t.id);
              return (
                <TouchableOpacity key={t.id} style={[s.tagChip, on && s.tagChipOn]} onPress={() => toggleTag(t.id)}>
                  <Ionicons name={t.icon as any} size={14} color={on ? "#FFF" : "#757575"} />
                  <Text style={[s.tagText, on && s.tagTextOn]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Feedback */}
          <View style={s.feedbackBox}>
            <TextInput
              style={s.feedbackInput}
              placeholder="Để lại lời nhắn động viên thợ (Ví dụ: Thợ nhiệt tình, vá nhanh sạch sẽ)..."
              placeholderTextColor="#9E9E9E"
              value={feedback}
              onChangeText={setFeedback}
              multiline
              numberOfLines={3}
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
            <Ionicons name="heart" size={16} color={customerPalette.accent} />
              <Text style={{ fontSize: 11, color: "#9E9E9E" }}>Ẩn danh đối với người khác</Text>
            </View>
          </View>
        </View>

        {/* CTAs */}
        <TouchableOpacity style={s.submitBtn} onPress={handleSubmit} activeOpacity={0.85}>
          {submitted
            ? <><Ionicons name="sync" size={20} color="#FFF" /><Text style={s.submitBtnText}>Cảm ơn bạn! Đang chuyển về trang chủ...</Text></>
            : <><Text style={s.submitBtnText}>Gửi đánh giá & Về trang chủ</Text><Ionicons name="arrow-forward" size={20} color="#FFF" /></>
          }
        </TouchableOpacity>

        <TouchableOpacity style={s.pdfBtn} onPress={() => Toast.show({ type: "info", text1: "Tính năng tải PDF sẽ có sớm" })}>
          <Ionicons name="download" size={18} color={customerPalette.accent} />
          <Text style={s.pdfBtnText}>Tải hóa đơn VAT (PDF)</Text>
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFF7ED" },
  scroll: { padding: 16, gap: 14 },
  successCard: { backgroundColor: "#FFF", borderRadius: 16, padding: 20, alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#E0E0E0" },
  checkBadge: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#2E7D32", alignItems: "center", justifyContent: "center" },
  successLabel: { fontSize: 11, color: "#2E7D32", fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
  successTitle: { fontSize: 24, fontWeight: "800", color: "#212121" },
  successSub: { fontSize: 13, color: "#757575", textAlign: "center", lineHeight: 20, maxWidth: 260 },
  warrantyChip: { width: "100%", flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F8F9FA", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#E0E0E0" },
  warrantyIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(46,125,50,0.1)", alignItems: "center", justifyContent: "center" },
  warrantyTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
  warrantyBody: { fontSize: 12, color: "#757575", marginTop: 2 },
  activeBadge: { backgroundColor: "rgba(46,125,50,0.15)", borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  activeBadgeText: { fontSize: 10, fontWeight: "700", color: "#2E7D32" },
  card: { backgroundColor: "#FFF", borderRadius: 16, padding: 14, gap: 12, borderWidth: 1, borderColor: "#E0E0E0", shadowColor: "#000", shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#E0E0E0", paddingBottom: 10 },
  receiptTitle: { fontSize: 13, fontWeight: "700", color: "#212121", textTransform: "uppercase", letterSpacing: 1 },
  orderCode: { fontSize: 11, color: "#757575", fontWeight: "700", backgroundColor: "#F5F5F5", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  mechRowSmall: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F5F5F5", borderRadius: 10, padding: 10 },
  avatarSm: { width: 48, height: 48, borderRadius: 24 },
  mechName: { fontSize: 14, fontWeight: "700", color: "#212121" },
  mechSub: { fontSize: 12, color: "#757575" },
  plate: { fontSize: 11, fontWeight: "700", color: "#FFF", backgroundColor: customerPalette.accent, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 4 },
  divider: { height: 1, backgroundColor: "#F0F0F0" },
  receiptRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  receiptLabel: { flexShrink: 1, fontSize: 13, color: "#757575" },
  receiptValue: { fontSize: 13, color: "#212121", fontWeight: "500", textAlign: "right", flex: 1, paddingLeft: 8 },
  totalBox: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 10, padding: 12 },
  totalLabel: { fontSize: 11, color: "#757575", fontWeight: "700", textTransform: "uppercase" },
  totalSub: { fontSize: 11, color: "#2E7D32" },
  totalAmount: { fontSize: 24, fontWeight: "800", color: customerPalette.accent },
  ratingHeadline: { fontSize: 18, fontWeight: "700", color: "#212121", textAlign: "center" },
  ratingSub: { fontSize: 13, color: "#757575", textAlign: "center" },
  starsRow: { flexDirection: "row", justifyContent: "center", gap: 6 },
  tagsLabel: { fontSize: 12, color: "#757575", fontWeight: "600", textAlign: "center" },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  tagChip: { paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, paddingHorizontal: 12, backgroundColor: "#F5F5F5", borderRadius: 18 },
  tagChipOn: { backgroundColor: customerPalette.accent },
  tagText: { fontSize: 12, color: "#757575" },
  tagTextOn: { color: "#FFF", fontWeight: "700" },
  feedbackBox: { backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  feedbackInput: { fontSize: 13, color: "#212121", minHeight: 72, textAlignVertical: "top" },
  submitBtn: { minHeight: 56, padding: 12, backgroundColor: customerPalette.accent, borderRadius: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: customerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  submitBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 16, fontWeight: "700", color: "#FFF" },
  pdfBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10 },
  pdfBtnText: { fontSize: 13, color: customerPalette.accent, fontWeight: "600" },
});
