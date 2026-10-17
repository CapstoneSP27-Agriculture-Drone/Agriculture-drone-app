/**
 * CustomerCompletedScreen — Native
 * Hóa đơn thật của đơn đã hoàn tất + gửi đánh giá lên BE (POST /orders/{id}/review).
 */
import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { FadeInView } from "../../ui/FadeInView";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "../../stores/AuthContext";
import { submitReview } from "../../api/orders";
import { formatVND } from "../../domain/money";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

const TAGS = [
  { id: "Đến rất nhanh", label: "Đến rất nhanh"},
  { id: "Giá đúng niêm yết", label: "Giá đúng niêm yết"},
  { id: "Thân thiện", label: "Thân thiện"},
  { id: "Tay nghề giỏi", label: "Tay nghề giỏi"},
] as const;

export default function CompletedScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder: order, setCurrentOrder } = useAuth();

  const [rating, setRating] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Khi sang đơn hàng mới, reset sạch form đánh giá và cờ submitted của đơn trước
  useEffect(() => {
    if (!order?.id) return;
    setRating(5);
    setTags([]);
    setFeedback("");
    setSubmitting(false);
    setSubmitted(false);
    setError(null);
  }, [order?.id]);

  // Không có đơn để hiển thị (vd. mở lại app) → về trang chủ.
  useEffect(() => {
    if (!order && !submitted) router.replace("/(customer)");
  }, [order, submitted]);

  if (!order) return null;

  const total = order.quote?.totalAmount ?? order.payment?.amount ?? order.callOutFee;
  const mechanicName = order.partner?.fullName ?? "Thợ Fix&Go";
  const paid = order.payment?.status === "CONFIRMED";

  const toggleTag = (id: string) =>
    setTags((p) => (p.includes(id) ? p.filter((t) => t !== id) : [...p, id]));

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const text = [...tags, feedback.trim()].filter(Boolean).join(" · ");
      await submitReview(order.id, rating, text);
      setSubmitted(true);
      setCurrentOrder(null);
      router.replace("/(customer)");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Không gửi được đánh giá.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView key={order.id} style={s.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Success banner */}
        <FadeInView index={0} style={s.successCard}>
          <View style={s.checkBadge}><Ionicons name="checkmark-circle" size={36} color="#FFF" /></View>
          <Text style={s.successLabel}>Dịch vụ đã hoàn tất</Text>
          <Text style={s.successTitle}>Cứu hộ thành công!</Text>
        </FadeInView>

        {/* Receipt */}
        <FadeInView index={1} style={s.card}>
          <View style={s.cardHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="receipt" size={20} color={customerPalette.accent} />
              <Text style={s.receiptTitle}>HÓA ĐƠN</Text>
            </View>
            <Text style={s.orderCode}>{order.orderCode}</Text>
          </View>
          <View style={s.mechRowSmall}>
            <View style={s.avatarSm}><Text style={s.avatarText}>{mechanicName.trim().charAt(0).toUpperCase()}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={s.mechName}>{mechanicName}</Text>
              <Text style={s.mechSub}>Thợ cứu hộ Fix&Go</Text>
            </View>
          </View>
          <View style={s.divider} />
          {[
            { label: "Hạng mục", value: order.serviceName },
            { label: "Thời gian hoàn tất", value: order.completedAt ? new Date(order.completedAt).toLocaleString("vi-VN") : "—" },
            { label: "Phương thức thanh toán", value: paid ? "Tiền mặt — thợ đã thu" : "Tiền mặt — chờ xác nhận" },
          ].map((r) => (
            <View key={r.label} style={s.receiptRow}>
              <Text style={s.receiptLabel}>{r.label}</Text>
              <Text style={s.receiptValue}>{r.value}</Text>
            </View>
          ))}
          <View style={s.totalBox}>
            <Text style={s.totalLabel}>Tổng thanh toán</Text>
            <Text style={s.totalAmount}>{formatVND(total)}</Text>
          </View>
        </FadeInView>

        {/* Rating */}
        <FadeInView index={2} style={s.card}>
          <Text style={s.ratingHeadline}>Bạn thấy dịch vụ của {mechanicName} thế nào?</Text>

          {/* Stars */}
          <View style={s.starsRow}>
            {[1, 2, 3, 4, 5].map((v) => (
              <TouchableOpacity accessibilityLabel={`${v} sao`} key={v} onPress={() => setRating(v)} activeOpacity={0.7}>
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
                  <Text style={[s.tagText, on && s.tagTextOn]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Feedback */}
          <View style={s.feedbackBox}>
            <TextInput
              style={s.feedbackInput}
              placeholder="Để lại lời nhắn cho thợ..."
              placeholderTextColor="#9E9E9E"
              value={feedback}
              onChangeText={setFeedback}
              multiline
              numberOfLines={3}
            />
          </View>
        </FadeInView>

        {error && <Text style={s.errorText}>{error}</Text>}

        {/* CTA */}
        <TouchableOpacity style={s.submitBtn} onPress={handleSubmit} disabled={submitting} activeOpacity={0.85}>
          {submitting
            ? <ActivityIndicator color="#FFF" />
            : <><Text style={s.submitBtnText}>Gửi đánh giá & Về trang chủ</Text><Ionicons name="arrow-forward" size={20} color="#FFF" /></>
          }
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
  successLabel: { fontSize: 12, color: "#2E7D32", fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
  successTitle: { fontSize: 24, fontWeight: "800", color: "#212121" },
  card: { backgroundColor: "#FFF", borderRadius: 16, padding: 14, gap: 12, borderWidth: 1, borderColor: "#E0E0E0", shadowColor: "#000", shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#E0E0E0", paddingBottom: 10 },
  receiptTitle: { fontSize: 13, fontWeight: "700", color: "#212121", textTransform: "uppercase", letterSpacing: 1 },
  orderCode: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", backgroundColor: "#F5F5F5", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  mechRowSmall: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F5F5F5", borderRadius: 10, padding: 10 },
  avatarSm: { width: 48, height: 48, borderRadius: 24, backgroundColor: customerPalette.soft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 18, fontWeight: "800", color: customerPalette.accent },
  errorText: { fontSize: 13, color: "#C62828", textAlign: "center", fontWeight: "600" },
  mechName: { fontSize: 14, fontWeight: "700", color: "#212121" },
  mechSub: { fontSize: 12, color: "#5F6B7A" },
  divider: { height: 1, backgroundColor: "#F0F0F0" },
  receiptRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  receiptLabel: { flexShrink: 1, fontSize: 13, color: "#5F6B7A" },
  receiptValue: { fontSize: 13, color: "#212121", fontWeight: "500", textAlign: "right", flex: 1, paddingLeft: 8 },
  totalBox: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 10, padding: 12 },
  totalLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  totalAmount: { fontSize: 24, fontWeight: "800", color: customerPalette.accent },
  ratingHeadline: { fontSize: 18, fontWeight: "700", color: "#212121", textAlign: "center" },
  starsRow: { flexDirection: "row", justifyContent: "center", gap: 6 },
  tagsLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "600", textAlign: "center" },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  tagChip: { paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, paddingHorizontal: 12, backgroundColor: "#F5F5F5", borderRadius: 18 },
  tagChipOn: { backgroundColor: customerPalette.accent },
  tagText: { fontSize: 12, color: "#5F6B7A" },
  tagTextOn: { color: "#FFF", fontWeight: "700" },
  feedbackBox: { backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  feedbackInput: { fontSize: 13, color: "#212121", minHeight: 72, textAlignVertical: "top" },
  submitBtn: { minHeight: 56, padding: 12, backgroundColor: customerPalette.accent, borderRadius: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: customerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  submitBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 16, fontWeight: "700", color: "#FFF" },
});
