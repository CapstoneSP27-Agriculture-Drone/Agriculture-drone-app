/**
 * CustomerHistoryScreen — Native
 * Port: onClick navigateToTracking → router.push, div→View, FlatList thay .map.
 */
import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, FlatList, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";

import { useAuth } from "../../stores/AuthContext";
import { formatVND } from "../../domain/money";
import { ORDER_STATUS_LABEL } from "../../domain/status";

const DEMO_ORDERS = [
  { id: "o1", orderCode: "#FG-8821", serviceId: "flat_tire", serviceName: "Vá lốp lưu động", orderStatus: "COMPLETED", addressText: "242 Cống Quỳnh, Q.1", totalAmount: 120000, completedAt: "2024-10-18T22:45:00Z", rating: 5, partnerName: "Nguyễn Văn Tuấn" },
  { id: "o2", orderCode: "#FG-8156", serviceId: "battery", serviceName: "Kích bình ắc quy", orderStatus: "COMPLETED", addressText: "95 Nam Kỳ Khởi Nghĩa, Q.1", totalAmount: 90000, completedAt: "2024-10-12T14:20:00Z", rating: 4, partnerName: "Trần Hữu Phước" },
  { id: "o3", orderCode: "#FG-7901", serviceId: "refuel", serviceName: "Cấp cứu xăng", orderStatus: "CANCELLED", addressText: "Ngã sáu Phù Đổng, Q.1", totalAmount: 0, completedAt: "2024-10-01T09:10:00Z", rating: null, partnerName: null },
];

const STATUS_COLOR: Record<string, string> = {
  COMPLETED: "#2E7D32", CANCELLED: "#C62828", IN_PROGRESS: "#1565C0", default: "#757575",
};

export default function HistoryScreen() {
  const { currentOrder } = useAuth();
  const [filter, setFilter] = useState<"ALL" | "COMPLETED" | "CANCELLED">("ALL");
  const orders = DEMO_ORDERS.filter((o) => filter === "ALL" || o.orderStatus === filter);

  return (
    <SafeAreaView style={s.safe}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#212121" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Lịch sử cứu hộ</Text>
        <View style={{ width: 36 }} />
      </View>

      {/* Filter chips */}
      <View style={s.filterRow}>
        {(["ALL", "COMPLETED", "CANCELLED"] as const).map((f) => (
          <TouchableOpacity key={f} style={[s.filterChip, filter === f && s.filterChipOn]} onPress={() => setFilter(f)}>
            <Text style={[s.filterText, filter === f && s.filterTextOn]}>
              {f === "ALL" ? "Tất cả" : f === "COMPLETED" ? "Hoàn tất" : "Đã hủy"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={s.emptyBox}>
            <Ionicons name="time-outline" size={40} color="#E0E0E0" />
            <Text style={s.emptyText}>Chưa có đơn nào</Text>
          </View>
        }
        renderItem={({ item: o }) => {
          const color = STATUS_COLOR[o.orderStatus] ?? STATUS_COLOR.default;
          const date = o.completedAt
            ? new Date(o.completedAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })
            : "";
          return (
            <Pressable
              style={s.card}
              onPress={() => o.orderStatus === "COMPLETED" && router.push({ pathname: "/(customer)/completed" })}
            >
              <View style={s.cardTop}>
                <View style={s.iconBox}><Ionicons name="construct-outline" size={20} color="#1565C0" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.svcName}>{o.serviceName}</Text>
                  <Text style={s.code}>{o.orderCode}</Text>
                </View>
                <View style={[s.statusChip, { backgroundColor: `${color}20` }]}>
                  <Text style={[s.statusText, { color }]}>{(ORDER_STATUS_LABEL as Record<string, string>)[o.orderStatus] ?? o.orderStatus}</Text>
                </View>
              </View>

              <View style={s.cardMid}>
                <Ionicons name="location-outline" size={14} color="#757575" />
                <Text style={s.addr} numberOfLines={1}>{o.addressText}</Text>
              </View>

              <View style={s.cardBottom}>
                {o.partnerName && <Text style={s.partnerName}>Thợ: {o.partnerName}</Text>}
                <View style={{ flex: 1 }} />
                {o.rating && (
                  <View style={s.ratingRow}>
                    {Array.from({ length: o.rating }).map((_, i) => <Ionicons key={i} name="star" size={12} color="#F59E0B" />)}
                  </View>
                )}
                <View style={{ alignItems: "flex-end" }}>
                  {o.totalAmount > 0 && <Text style={s.amount}>{formatVND(o.totalAmount)}</Text>}
                  <Text style={s.date}>{date}</Text>
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8F9FA" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#F5F5F5" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#212121" },
  filterRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginBottom: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: "#F5F5F5", borderRadius: 20 },
  filterChipOn: { backgroundColor: "#1565C0" },
  filterText: { fontSize: 13, color: "#757575", fontWeight: "600" },
  filterTextOn: { color: "#FFF", fontWeight: "700" },
  list: { paddingHorizontal: 16, gap: 10, paddingBottom: 24 },
  card: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: "#E0E0E0", shadowColor: "#000", shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  iconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: "#E3F2FD", alignItems: "center", justifyContent: "center" },
  svcName: { fontSize: 15, fontWeight: "700", color: "#212121" },
  code: { fontSize: 11, color: "#9E9E9E", fontWeight: "600", marginTop: 2 },
  statusChip: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontSize: 11, fontWeight: "700" },
  cardMid: { flexDirection: "row", alignItems: "center", gap: 4 },
  addr: { flex: 1, fontSize: 12, color: "#757575" },
  cardBottom: { flexDirection: "row", alignItems: "center", gap: 8 },
  partnerName: { fontSize: 12, color: "#424242", flex: 1 },
  ratingRow: { flexDirection: "row", gap: 2 },
  amount: { fontSize: 15, fontWeight: "700", color: "#1565C0" },
  date: { fontSize: 11, color: "#9E9E9E", marginTop: 2 },
  emptyBox: { alignItems: "center", paddingTop: 60, gap: 10 },
  emptyText: { fontSize: 15, color: "#9E9E9E" },
});
