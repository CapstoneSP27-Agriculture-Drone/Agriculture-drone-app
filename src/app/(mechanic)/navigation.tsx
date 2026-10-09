/**
 * MechanicNavigationScreen — Native
 * Port: <a href="tel:..."> → Linking.openURL, map → ImageBackground/View.
 */
import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Linking, Image, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker } from "react-native-maps";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { useAuth } from "../../stores/AuthContext";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const partnerPalette = AuthPalettes.partner;
import { DEFAULT_MECHANIC } from "../../constants/data";
import { arriveAtOrder } from "../../api/partner";

export default function MechanicNavigationScreen() {
  const layout = useResponsiveLayout();
  const { activeOrder: currentJob } = useAuth();
  const live = currentJob;
  const [speed, setSpeed] = useState(32);
  const [arriving, setArriving] = useState(false);

  const handleArrived = async () => {
    setArriving(true);
    try {
      if (live) await arriveAtOrder(live?.id ?? "");
      router.replace("/(mechanic)/quote-create");
    } catch (e: any) {
      Toast.show({ type: "error", text1: "Lỗi", text2: e.message ?? "Không cập nhật được trạng thái." });
    } finally {
      setArriving(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView style={s.scroll} contentContainerStyle={[layout.contentStyle, { flexGrow: 1 }]} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
      {/* Turn-by-turn banner */}
      <View style={[s.turnBanner, { paddingHorizontal: layout.gutter }]}>
        <View style={s.turnIconBox}><Ionicons name="return-up-forward" size={28} color="#FFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.turnSub}>Sau 150m nữa</Text>
          <Text style={s.turnDir}>Rẽ phải vào Nguyễn Trãi</Text>
        </View>
        <View style={s.speedBox}>
          <Text style={s.speedVal}>{speed}</Text>
          <Text style={s.speedUnit}>km/h</Text>
        </View>
      </View>

      {/* Map placeholder */}
      <View style={[s.mapBox, { height: layout.mapHeight }]}>
        {/* Route info pill */}
        <View style={s.routePill}>
          <View style={s.routeDot} />
          <Text style={s.routeDist}>Còn 850m</Text>
          <Text style={s.routeSep}>•</Text>
          <Text style={s.routeEta}>~3 phút</Text>
        </View>

        {/* Compass */}
        <TouchableOpacity style={s.compassBtn} onPress={() => setSpeed((p) => p === 32 ? 38 : 32)}>
          <Ionicons name="compass" size={22} color="#FFF" />
        </TouchableOpacity>

        {/* Map center icon */}
        <View style={s.mapCenter}>
          <Ionicons name="navigate" size={48} color={partnerPalette.accent} />
          <Text style={s.mapLabel}>Đang điều hướng đến khách</Text>
        </View>

        {/* Moving marker */}
        <View style={s.markerBox}>
          <View style={s.marker}><Ionicons name="navigate" size={22} color="#FFF" /></View>
          <Text style={s.markerLabel}>Xe của bạn</Text>
        </View>
      </View>

      {/* Bottom deck */}
      <View style={[s.deck, { paddingHorizontal: layout.gutter, gap: layout.sectionGap }]}>
        <View style={s.handle} />

        {/* Customer info */}
        <View style={[s.custRow, layout.isCompact && { flexWrap: 'wrap' }]}>
          <View style={s.avatarBox}><Ionicons name="person" size={28} color={partnerPalette.accent} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={s.custName}>{live?.contactName ?? "Trần Thị Mai Lan"}</Text>
              <View style={s.vipBadge}><Text style={s.vipText}>VIP</Text></View>
            </View>
            <Text style={s.custSvc}>{live ? `${live.serviceName} • ${live.orderCode}` : "Honda Vision 2022 • 59-P1 888.88"}</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity style={s.callBtn} onPress={() => Linking.openURL(`tel:${live?.contactPhone ?? "0908123456"}`)}>
              <Ionicons name="call" size={20} color="#FFF" />
            </TouchableOpacity>
            <TouchableOpacity style={s.msgBtn} onPress={() => Toast.show({ type: "info", text1: "Đã gửi tin: Tôi sắp đến nhé!" })}>
              <Ionicons name="chatbubble-outline" size={20} color="#212121" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Destination */}
        <View style={s.destBox}>
          <Ionicons name="location" size={18} color={partnerPalette.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.destLabel}>Điểm đến cứu hộ</Text>
            <Text style={s.destAddr}>{live?.addressText ?? "242 Cống Quỳnh, P. Phạm Ngũ Lão, Q.1"}</Text>
            <Text style={s.destNote}>Ghi chú: {live?.note ?? "Xe Vision đỏ dựng trước cổng Circle K"}</Text>
          </View>
        </View>

        {/* Actions */}
        <View style={s.actions}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={22} color="#757575" />
          </TouchableOpacity>
          <TouchableOpacity style={s.arrivedBtn} onPress={handleArrived} disabled={arriving}>
            {arriving ? <ActivityIndicator color="#FFF" /> : (
              <><Ionicons name="checkmark-circle" size={22} color="#FFF" /><Text style={s.arrivedBtnText}>ĐÃ TỚI NƠI • LẬP BÁO GIÁ</Text></>
            )}
          </TouchableOpacity>
        </View>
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
  turnSub: { fontSize: 11, color: "#DBEAFE", fontWeight: "700", textTransform: "uppercase" },
  turnDir: { fontSize: 18, color: "#FFF", fontWeight: "700" },
  speedBox: { alignItems: "center", backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  speedVal: { fontSize: 22, fontWeight: "800", color: "#FFF" },
  speedUnit: { fontSize: 10, color: "rgba(255,255,255,0.6)", textTransform: "uppercase" },
  mapBox: { height: 260, backgroundColor: "#BBDEFB", position: "relative", alignItems: "center", justifyContent: "center" },
  routePill: { position: "absolute", top: 12, left: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(26,33,48,0.85)", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  routeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#69F0AE" },
  routeDist: { fontSize: 14, fontWeight: "700", color: "#FFF" },
  routeSep: { color: "rgba(255,255,255,0.5)" },
  routeEta: { fontSize: 14, fontWeight: "700", color: "#DBEAFE" },
  compassBtn: { position: "absolute", top: 12, right: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(26,33,48,0.7)", alignItems: "center", justifyContent: "center" },
  mapCenter: { alignItems: "center", gap: 6 },
  mapLabel: { fontSize: 14, fontWeight: "600", color: partnerPalette.accent },
  markerBox: { position: "absolute", bottom: 20, alignItems: "center" },
  marker: { width: 48, height: 48, borderRadius: 24, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center", shadowColor: partnerPalette.accent, shadowOpacity: 0.5, shadowRadius: 8, elevation: 6 },
  markerLabel: { marginTop: 4, fontSize: 11, fontWeight: "700", backgroundColor: "rgba(0,0,0,0.7)", color: "#FFF", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  deck: { flexGrow: 1, backgroundColor: "#FFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -20, padding: 16, paddingBottom: 24, gap: 14 },
  handle: { width: 36, height: 4, backgroundColor: "#E0E0E0", borderRadius: 2, alignSelf: "center" },
  custRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatarBox: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#E3F2FD", alignItems: "center", justifyContent: "center" },
  custName: { flexShrink: 1, fontSize: 17, fontWeight: "700", color: "#212121" },
  vipBadge: { backgroundColor: "#E3F2FD", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  vipText: { fontSize: 10, color: partnerPalette.accent, fontWeight: "700" },
  custSvc: { fontSize: 12, color: "#757575" },
  callBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  msgBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#F5F5F5", alignItems: "center", justifyContent: "center" },
  destBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  destLabel: { fontSize: 11, color: "#9E9E9E", fontWeight: "700", textTransform: "uppercase" },
  destAddr: { fontSize: 14, fontWeight: "600", color: "#212121", marginTop: 2 },
  destNote: { fontSize: 12, color: partnerPalette.accent, marginTop: 4 },
  actions: { flexDirection: "row", gap: 10 },
  backBtn: { width: 56, height: 56, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  arrivedBtn: { flex: 1, minHeight: 56, padding: 12, backgroundColor: partnerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: partnerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  arrivedBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: "700", color: "#FFF" },
});
