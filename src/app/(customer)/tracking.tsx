/**
 * CustomerTrackingScreen — Native
 * Port: href=tel → Linking.openURL, confirmDialog → Alert.alert,
 *       MapView → ảnh static (cần react-native-maps Phase 4),
 *       input/Modal chat → Modal + TextInput.
 */
import { useState } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Alert, Modal, TextInput, FlatList, Linking, Image, KeyboardAvoidingView, Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import MapView, { Marker } from "react-native-maps";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { DEFAULT_MECHANIC } from "../../constants/data";
import { confirmOrder, cancelOrder } from "../../api/orders";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

const STEPS = [
  { label: "Đã nhận", icon: "checkmark" },
  { label: "Đang đến", icon: "navigate" },
  { label: "Đã tới", icon: "location" },
  { label: "Sửa chữa", icon: "build" },
] as const;

type ChatMsg = { sender: "mechanic" | "customer"; text: string };

export default function TrackingScreen() {
  const layout = useResponsiveLayout();
  const { currentOrder, setCurrentOrder } = useAuth();
  const live = currentOrder;
  const mechanicName = live?.partner?.fullName ?? DEFAULT_MECHANIC.name;
  const mechanicPhone = live?.partner?.phone ?? DEFAULT_MECHANIC.phone;
  const arrived = live ? live.status !== "ASSIGNED" : false;
  const stepIndex = !live ? 1 : live.status === "ASSIGNED" ? 1
    : ["ARRIVED", "CHECKING", "WAITING_FOR_APPROVAL", "APPROVED"].includes(live.status) ? 2 : 3;

  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([
    { sender: "mechanic", text: "Chào bạn, tôi đang qua ngã sáu Phù Đổng, tầm 6-7 phút nữa có mặt nhé!" },
  ]);

  const sendMsg = (text?: string) => {
    const t = text ?? chatInput.trim();
    if (!t) return;
    setMessages((p) => [...p, { sender: "customer", text: t }]);
    setChatInput("");
    setChatOpen(true);
    setTimeout(() =>
      setMessages((p) => [...p, { sender: "mechanic", text: "Dạ tôi thấy rồi, tôi đang chạy xe tới ngay đây!" }]),
      900
    );
  };

  const handleCancel = () => {
    Alert.alert(
      "Hủy yêu cầu?",
      `Thợ ${mechanicName} đang trên đường tới. Bạn có chắc muốn hủy chuyến cứu hộ này?`,
      [
        { text: "Giữ lại", style: "cancel" },
        {
          text: "Hủy chuyến", style: "destructive", onPress: async () => {
            if (live) { try { await cancelOrder(live.id, "CUSTOMER_CANCEL"); } catch {} }
            setCurrentOrder(null);
            router.replace("/(customer)");
          },
        },
      ]
    );
  };

  const handleArrivedDemo = () => {
    router.push("/(customer)/quote-review");
  };

  const QUICK_MSGS = [
    "🏪 Tôi đang đứng trước Circle K",
    "🌧️ Tôi mặc áo mưa màu xanh",
    "🚦 Ngay góc ngã tư đèn đỏ",
  ];

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={[layout.contentStyle, { paddingBottom: layout.bottomSpace }]} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
        {/* Map placeholder */}
        <View style={[s.mapBox, { height: layout.mapHeight }]}>
          <View style={s.etaPill}>
            <View style={s.liveDot} />
            <Text style={s.etaText}>{arrived ? (live?.status ?? "Đang xử lý") : "Đến trong 6 - 8 phút"}</Text>
            <Text style={s.etaDist}>• 1.2 km</Text>
          </View>
          <View style={s.mapCenter}>
            <Ionicons name="navigate" size={48} color={customerPalette.accent} />
            <Text style={s.mapLabel}>Thợ đang di chuyển đến bạn</Text>
          </View>
          <View style={s.addrPill}>
            <Ionicons name="location" size={14} color={customerPalette.accent} />
            <Text style={s.addrPillText} numberOfLines={1}>{live?.addressText ?? "242 Cống Quỳnh, Q.1"}</Text>
          </View>
        </View>

        <View style={[s.sheet, { paddingHorizontal: layout.gutter }]}>
          {/* Demo: thợ tới */}
          <TouchableOpacity style={s.arrivedBtn} onPress={handleArrivedDemo}>
            <Ionicons name="build" size={20} color="#FFF" />
            <Text style={s.arrivedBtnText}>Thợ Tuấn đã đến nơi! Bấm để xem Báo giá →</Text>
          </TouchableOpacity>

          {/* Header */}
          <View style={s.row}>
            <View>
              <Text style={s.subLabel}>{arrived ? "Thợ đang xử lý tại chỗ" : "Đang khẩn cấp di chuyển"}</Text>
              <Text style={s.etaBig}>{arrived ? (live?.status ?? "Đang xử lý") : "7 phút"} <Text style={s.etaSub}>(1.2 km)</Text></Text>
            </View>
            <View style={s.statusBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#FFF" />
              <Text style={s.statusBadgeText}>{live?.status ?? "Đã nhận đơn"}</Text>
            </View>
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
              <Image source={{ uri: DEFAULT_MECHANIC.avatar }} style={s.mechAvatar} />
              <View style={s.topBadge}><Text style={s.topBadgeText}>TOP THỢ</Text></View>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={s.row}>
                <Text style={s.mechName}>{mechanicName}</Text>
                <Ionicons name="checkmark-circle" size={18} color="#2E7D32" />
              </View>
              <View style={s.row}>
                <Ionicons name="star" size={14} color="#F59E0B" />
                <Text style={s.mechRating}>4.9 <Text style={s.mechRatingCount}>(1.420 đánh giá)</Text></Text>
              </View>
              <View style={s.vehicleBadge}>
                <Ionicons name="bicycle" size={14} color="#757575" />
                <Text style={s.vehicleText}>{DEFAULT_MECHANIC.vehicle} • <Text style={s.plate}>{DEFAULT_MECHANIC.licensePlate}</Text></Text>
              </View>
            </View>
          </View>

          {/* Action buttons */}
          <View style={[s.actions, layout.isCompact && { flexDirection: 'column' }]}>
            <TouchableOpacity style={s.callBtn} onPress={() => Linking.openURL(`tel:${mechanicPhone}`)}>
              <Ionicons name="call" size={22} color="#FFF" />
              <Text style={s.callBtnText}>Gọi cho thợ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.chatBtn} onPress={() => setChatOpen(true)}>
              <Ionicons name="chatbubble-outline" size={22} color="#212121" />
              <Text style={s.chatBtnText}>Nhắn tin</Text>
            </TouchableOpacity>
          </View>

          {/* Quick msgs */}
          <Text style={s.quickLabel}>Tin nhắn nhanh vị trí:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {QUICK_MSGS.map((m) => (
                <TouchableOpacity key={m} style={s.quickPill} onPress={() => sendMsg(m)}>
                  <Text style={s.quickPillText}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          {/* Safety */}
          <View style={s.safetyCard}>
            <View style={s.safetyIcon}><Ionicons name="shield-checkmark" size={18} color={customerPalette.accent} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.safetyTitle}>Lưu ý an toàn nhận diện</Text>
              <Text style={s.safetyBody}>Kiểm tra đúng biển số xe <Text style={{ fontWeight: "700", color: "#212121" }}>{DEFAULT_MECHANIC.licensePlate}</Text> và áo đồng phục gắn logo Fix&Go màu cam đậm trước khi bàn giao xe.</Text>
            </View>
          </View>

          {/* Cancel link */}
          <View style={[s.footRow, layout.isCompact && { flexDirection: 'column', alignItems: 'flex-start', gap: 12 }]}>
            <TouchableOpacity onPress={handleCancel}><Text style={s.cancelText}>Hủy yêu cầu cứu hộ</Text></TouchableOpacity>
            <View style={s.row}><Ionicons name="shield-checkmark" size={14} color="#2E7D32" /><Text style={s.warrantyText}>Bảo hiểm 30 ngày</Text></View>
          </View>
        </View>
      </ScrollView>

      {/* Chat Modal */}
      <Modal visible={chatOpen} animationType="slide" transparent onRequestClose={() => setChatOpen(false)}>
        <KeyboardAvoidingView style={s.chatOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[s.chatSheet, layout.contentStyle, { paddingBottom: Math.max(layout.insets.bottom, 16) }]}>
            <View style={s.chatHeader}>
              <View style={s.liveDot} /><Text style={s.chatTitle}>Chat trực tiếp với {mechanicName}</Text>
              <TouchableOpacity onPress={() => setChatOpen(false)}><Ionicons name="close" size={20} color="#212121" /></TouchableOpacity>
            </View>
            <ScrollView style={s.chatHistory} contentContainerStyle={{ gap: 8, padding: 8 }}>
              {messages.map((m, i) => (
                <View key={i} style={[s.bubble, m.sender === "customer" && s.bubbleRight]}>
                  <Text style={m.sender === "customer" ? s.bubbleTextRight : s.bubbleTextLeft}>{m.text}</Text>
                </View>
              ))}
            </ScrollView>
            <View style={s.chatInputRow}>
              <TextInput
                style={s.chatInput}
                placeholder="Nhập tin nhắn cho thợ..."
                value={chatInput}
                onChangeText={setChatInput}
                onSubmitEditing={() => sendMsg()}
                returnKeyType="send"
              />
              <TouchableOpacity style={s.chatSend} onPress={() => sendMsg()}>
                <Ionicons name="send" size={20} color="#FFF" />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8F9FA" },
  mapBox: { height: 260, backgroundColor: "#BBDEFB", position: "relative", alignItems: "center", justifyContent: "center" },
  etaPill: { position: "absolute", top: 16, left: 16, right: 60, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#2E7D32" },
  etaText: { fontSize: 14, fontWeight: "700", color: "#212121" },
  etaDist: { fontSize: 12, color: "#757575" },
  mapCenter: { alignItems: "center", gap: 8 },
  mapLabel: { fontSize: 14, fontWeight: "600", color: customerPalette.accent },
  addrPill: { position: "absolute", bottom: 12, left: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, maxWidth: "80%" },
  addrPillText: { fontSize: 12, color: "#424242", fontWeight: "500" },
  sheet: { backgroundColor: "#FFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -16, padding: 16, gap: 14, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 12, elevation: 6 },
  arrivedBtn: { padding: 12, backgroundColor: "#F9A825", borderRadius: 14, minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  arrivedBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: "700", color: "#FFF" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  subLabel: { fontSize: 11, color: customerPalette.accent, fontWeight: "700", textTransform: "uppercase" },
  etaBig: { fontSize: 24, fontWeight: "800", color: "#212121" },
  etaSub: { fontSize: 14, fontWeight: "400", color: "#757575" },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#2E7D32", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  statusBadgeText: { fontSize: 11, fontWeight: "700", color: "#FFF" },
  progressCard: { backgroundColor: "#F5F5F5", borderRadius: 14, padding: 12, gap: 8 },
  stepsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepItem: { flex: 1, alignItems: "center" },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#E0E0E0", alignItems: "center", justifyContent: "center" },
  stepDone: { backgroundColor: customerPalette.accent },
  stepActive: { backgroundColor: customerPalette.accentPressed, borderWidth: 3, borderColor: customerPalette.border },
  stepLabels: { flexDirection: "row", justifyContent: "space-between" },
  stepLabel: { fontSize: 10, color: "#9E9E9E", width: "25%", textAlign: "center" },
  stepLabelActive: { color: customerPalette.accent, fontWeight: "700" },
  mechCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#F8F9FA", borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "#E0E0E0" },
  mechAvatarBox: { width: 64, height: 64, borderRadius: 12, overflow: "hidden", position: "relative" },
  mechAvatar: { width: "100%", height: "100%" },
  topBadge: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "rgba(21,101,192,0.9)", paddingVertical: 2, alignItems: "center" },
  topBadgeText: { fontSize: 8, fontWeight: "700", color: "#FFF" },
  mechName: { flexShrink: 1, fontSize: 17, fontWeight: "700", color: "#212121" },
  mechRating: { fontSize: 14, fontWeight: "700", color: "#212121" },
  mechRatingCount: { fontSize: 12, color: "#757575", fontWeight: "400" },
  vehicleBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#E0E0E0", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  vehicleText: { flexShrink: 1, fontSize: 12, color: "#424242" },
  plate: { fontWeight: "700", color: customerPalette.accent },
  actions: { flexDirection: "row", gap: 10 },
  callBtn: { flex: 1, minHeight: 52, padding: 12, backgroundColor: customerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  callBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 15, fontWeight: "700", color: "#FFF" },
  chatBtn: { flex: 1, minHeight: 52, padding: 12, backgroundColor: "#F5F5F5", borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: "#E0E0E0" },
  chatBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 15, fontWeight: "700", color: "#212121" },
  quickLabel: { fontSize: 11, color: "#9E9E9E" },
  quickPill: { backgroundColor: "#F5F5F5", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  quickPillText: { fontSize: 12, color: "#424242" },
  safetyCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: customerPalette.soft, borderRadius: 14, padding: 12 },
  safetyIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#BBDEFB", alignItems: "center", justifyContent: "center" },
  safetyTitle: { fontSize: 13, fontWeight: "700", color: "#212121", marginBottom: 4 },
  safetyBody: { fontSize: 12, color: "#424242", lineHeight: 18 },
  footRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cancelText: { fontSize: 13, color: "#757575" },
  warrantyText: { fontSize: 12, color: "#2E7D32" },
  // Chat modal
  chatOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  chatSheet: { backgroundColor: "#FFF", borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "70%", paddingBottom: 16 },
  chatHeader: { flexDirection: "row", alignItems: "center", gap: 8, padding: 16, borderBottomWidth: 1, borderBottomColor: "#E0E0E0" },
  chatTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: "#212121" },
  chatHistory: { maxHeight: 200 },
  bubble: { maxWidth: "80%", padding: 10, backgroundColor: "#F5F5F5", borderRadius: 14, alignSelf: "flex-start" },
  bubbleRight: { backgroundColor: customerPalette.accent, alignSelf: "flex-end" },
  bubbleTextLeft: { fontSize: 14, color: "#212121" },
  bubbleTextRight: { fontSize: 14, color: "#FFF" },
  chatInputRow: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  chatInput: { flex: 1, height: 44, backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 12, fontSize: 14, color: "#212121" },
  chatSend: { width: 44, height: 44, backgroundColor: customerPalette.accent, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
