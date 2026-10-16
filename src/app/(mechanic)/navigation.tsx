/**
 * MechanicNavigationScreen — Native
 * Đơn thật thợ vừa nhận: bản đồ điểm đến, liên hệ khách, "Đã tới nơi" → bắt đầu kiểm tra xe.
 */
import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Linking, Alert, ActivityIndicator, Image } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { OsmMapView } from "../../components/OsmMapView";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";
import { arriveAtOrder, startChecking, withdrawOrder } from "../../api/partner";

const partnerPalette = AuthPalettes.partner;

export default function MechanicNavigationScreen() {
  const layout = useResponsiveLayout();
  const { activeOrder: live, setActiveOrder, refreshPartner } = useAuth();
  const [arriving, setArriving] = useState(false);

  if (!live) {
    return (
      <SafeAreaView style={[s.safe, { alignItems: "center", justifyContent: "center", gap: 12 }]}>
        <Text style={{ color: "#FFF" }}>Chưa có đơn đang thực hiện.</Text>
        <TouchableOpacity onPress={() => router.replace("/(mechanic)/dashboard")}>
          <Text style={{ color: "#DBEAFE", fontWeight: "700" }}>Về bảng tin</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const destination = { latitude: live.lat, longitude: live.lng };
  const customerName = live.contactName ?? live.contactPhone ?? live.orderCode;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${live.lat},${live.lng}&travelmode=motorcycle`;

  const handleArrived = async () => {
    setArriving(true);
    try {
      await arriveAtOrder(live.id);
      setActiveOrder(await startChecking(live.id));
      router.replace("/(mechanic)/quote-create");
    } catch (e: any) {
      Toast.show({ type: "error", text1: "Lỗi", text2: e.message ?? "Không cập nhật được trạng thái." });
    } finally {
      setArriving(false);
    }
  };

  // Truoc khi toi noi: tho RUT khoi don, don duoc phat lai cho tho khac va khach khong bi huy.
  const handleWithdraw = () => {
    Alert.alert(
      `Rút khỏi đơn ${live.orderCode}?`,
      "Đơn sẽ được chuyển cho thợ khác, khách không bị huỷ và bạn sẽ không được mời lại đơn này.",
      [
        { text: "Giữ đơn", style: "cancel" },
        {
          text: "Rút khỏi đơn", style: "destructive", onPress: async () => {
            try {
              await withdrawOrder(live.id, "Đối tác rút khỏi đơn");
              setActiveOrder(null);
              void refreshPartner();
              router.replace("/(mechanic)/dashboard");
            } catch (e: any) {
              Toast.show({ type: "error", text1: "Lỗi", text2: e.message ?? "Không thể rút khỏi đơn." });
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView style={s.scroll} contentContainerStyle={[layout.contentStyle, { flexGrow: 1 }]} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
      {/* Destination banner */}
      <View style={[s.turnBanner, { paddingHorizontal: layout.gutter }]}>
        <View style={s.turnIconBox}><Ionicons name="location" size={28} color="#FFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.turnSub}>Điểm đến cứu hộ</Text>
          <Text style={s.turnDir} numberOfLines={2}>{live.addressText}</Text>
        </View>
        <TouchableOpacity style={s.dirBtn} onPress={() => Linking.openURL(directionsUrl)}>
          <Ionicons name="navigate" size={18} color="#FFF" />
          <Text style={s.dirBtnText}>Chỉ đường</Text>
        </TouchableOpacity>
      </View>

      {/* Map */}
      <View style={[s.mapBox, { height: layout.mapHeight }]}>
        <OsmMapView
          style={StyleSheet.absoluteFill}
          initialRegion={{ ...destination, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
          markers={[
            {
              id: 'destination',
              latitude: destination.latitude,
              longitude: destination.longitude,
              title: customerName,
              color: partnerPalette.accent,
            },
          ]}
        />
      </View>

      {/* Bottom deck */}
      <View style={[s.deck, { paddingHorizontal: layout.gutter, gap: layout.sectionGap }]}>
        <View style={s.handle} />

        {/* Customer info */}
        <View style={[s.custRow, layout.isCompact && { flexWrap: 'wrap' }]}>
          <View style={s.avatarBox}><Ionicons name="person" size={28} color={partnerPalette.accent} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.custName}>{customerName}</Text>
            <Text style={s.custSvc}>{`${live.serviceName} • ${live.orderCode}`}</Text>
          </View>
          {!!live.contactPhone && (
            <TouchableOpacity accessibilityLabel="Gọi cho khách" style={s.callBtn} onPress={() => Linking.openURL(`tel:${live.contactPhone}`)}>
              <Ionicons name="call" size={20} color="#FFF" />
            </TouchableOpacity>
          )}
        </View>

        {/* Note + scene photos */}
        <View style={s.destBox}>
          <Ionicons name="create-outline" size={18} color={partnerPalette.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.destLabel}>Ghi chú của khách</Text>
            <Text style={s.destAddr}>{live.note || "—"}</Text>
            {(live.photoUrls?.length ?? 0) > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {(live.photoUrls ?? []).map((u) => (
                    <TouchableOpacity accessibilityLabel="Xem ảnh hiện trường" key={u} onPress={() => Linking.openURL(u)}>
                      <Image source={{ uri: u }} style={s.photo} />
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        </View>

        {/* Actions */}
        <View style={s.actions}>
          <TouchableOpacity accessibilityLabel="Quay lại" style={s.backBtn} onPress={() => router.replace("/(mechanic)/dashboard")}>
            <Ionicons name="arrow-back" size={22} color="#5F6B7A" />
          </TouchableOpacity>
          <TouchableOpacity style={s.arrivedBtn} onPress={handleArrived} disabled={arriving}>
            {arriving ? <ActivityIndicator color="#FFF" /> : (
              <><Ionicons name="checkmark-circle" size={22} color="#FFF" /><Text style={s.arrivedBtnText}>ĐÃ TỚI NƠI • LẬP BÁO GIÁ</Text></>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={s.cancelBtn} onPress={handleWithdraw} accessibilityRole="button">
          <Ionicons name="close-circle-outline" size={19} color="#B42318" />
          <Text style={s.cancelBtnText}>RÚT KHỎI ĐƠN</Text>
        </TouchableOpacity>
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1A2130" },
  scroll: { flex: 1, backgroundColor: '#FFFFFF' },
  turnBanner: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#1A2130", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)" },
  turnIconBox: { width: 48, height: 48, borderRadius: 14, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  turnSub: { fontSize: 12, color: "#DBEAFE", fontWeight: "700", textTransform: "uppercase" },
  turnDir: { fontSize: 18, color: "#FFF", fontWeight: "700" },
  mapBox: { height: 260, backgroundColor: "#BBDEFB", position: "relative", overflow: "hidden" },
  deck: { flexGrow: 1, backgroundColor: "#FFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -20, padding: 16, paddingBottom: 24, gap: 14 },
  handle: { width: 36, height: 4, backgroundColor: "#E0E0E0", borderRadius: 2, alignSelf: "center" },
  custRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatarBox: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#E3F2FD", alignItems: "center", justifyContent: "center" },
  custName: { flexShrink: 1, fontSize: 17, fontWeight: "700", color: "#212121" },
  custSvc: { fontSize: 12, color: "#5F6B7A" },
  callBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  destBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  destLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  destAddr: { fontSize: 14, fontWeight: "600", color: "#212121", marginTop: 2 },
  actions: { flexDirection: "row", gap: 10 },
  dirBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  dirBtnText: { fontSize: 13, fontWeight: "700", color: "#FFF" },
  photo: { width: 72, height: 72, borderRadius: 10, backgroundColor: "#E0E0E0" },
  cancelBtn: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 14, borderWidth: 1, borderColor: "rgba(217,45,32,0.4)" },
  cancelBtnText: { fontSize: 13, fontWeight: "700", color: "#B42318" },
  backBtn: { width: 56, height: 56, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  arrivedBtn: { flex: 1, minHeight: 56, padding: 12, backgroundColor: partnerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: partnerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  arrivedBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: "700", color: "#FFF" },
});
