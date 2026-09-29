/**
 * CustomerProfileScreen — Native
 */
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView, Image, Alert } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import { useAuth } from "../../stores/AuthContext";

export default function ProfileScreen() {
  const { user, handleLogout: logout } = useAuth();

  const handleLogout = () => {
    Alert.alert("Đăng xuất?", "Bạn có chắc muốn thoát tài khoản?", [
      { text: "Hủy", style: "cancel" },
      { text: "Đăng xuất", style: "destructive", onPress: logout },
    ]);
  };

  const items = [
    { icon: "shield-checkmark", label: "Phiếu bảo hành & Hồ sơ sửa chữa", badge: "3 phiếu" },
    { icon: "card", label: "Phương thức thanh toán", badge: null },
    { icon: "notifications", label: "Thông báo cứu hộ", badge: null },
    { icon: "help-circle", label: "Trợ giúp & Liên hệ", badge: null },
    { icon: "document-text", label: "Chính sách & Điều khoản", badge: null },
  ];

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="arrow-back" size={22} color="#212121" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Tài khoản</Text>
          <TouchableOpacity style={s.editBtn} onPress={() => Toast.show({ type: "info", text1: "Chỉnh sửa hồ sơ sẽ có sớm" })}>
            <Ionicons name="create-outline" size={20} color="#1565C0" />
          </TouchableOpacity>
        </View>

        {/* User card */}
        <View style={s.userCard}>
          <View style={s.avatar}>
            <Ionicons name="person" size={32} color="#1565C0" />
            <View style={s.verifiedDot}><Ionicons name="checkmark" size={10} color="#FFF" /></View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.userName}>{user?.fullName ?? "Khách hàng Fix&Go"}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="shield-checkmark" size={14} color="#2E7D32" />
              <Text style={s.userSub}>Tài khoản đã xác thực</Text>
            </View>
            <View style={s.tierBadge}><Text style={s.tierText}>⭐ Thành viên Bạc</Text></View>
          </View>
        </View>

        {/* Stats */}
        <View style={s.statsRow}>
          {[{ label: "Tổng cứu hộ", value: "8" }, { label: "Km đã cứu", value: "12.4" }, { label: "Đánh giá TB", value: "4.8" }].map((st) => (
            <View key={st.label} style={s.statItem}>
              <Text style={s.statValue}>{st.value}</Text>
              <Text style={s.statLabel}>{st.label}</Text>
            </View>
          ))}
        </View>

        {/* Menu items */}
        <View style={s.menuCard}>
          {items.map((item, i) => (
            <TouchableOpacity key={item.label} style={[s.menuItem, i < items.length - 1 && s.menuDivider]}
              onPress={() => Toast.show({ type: "info", text1: item.label, text2: "Tính năng sẽ có trong phiên bản tiếp theo" })}>
              <View style={s.menuIconBox}><Ionicons name={item.icon as any} size={20} color="#1565C0" /></View>
              <Text style={s.menuLabel}>{item.label}</Text>
              {item.badge && <View style={s.menuBadge}><Text style={s.menuBadgeText}>{item.badge}</Text></View>}
              <Ionicons name="chevron-forward" size={18} color="#BDBDBD" />
            </TouchableOpacity>
          ))}
        </View>

        {/* Logout */}
        <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#E53935" />
          <Text style={s.logoutText}>Đăng xuất tài khoản</Text>
        </TouchableOpacity>

        <Text style={s.version}>Fix&Go v1.0.0 (MVP) • Made with ❤️ in Hồ Chí Minh</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8F9FA" },
  scroll: { padding: 16, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#F5F5F5" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#212121" },
  editBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#E3F2FD" },
  userCard: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#FFF", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#E0E0E0" },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#E3F2FD", alignItems: "center", justifyContent: "center", position: "relative" },
  verifiedDot: { position: "absolute", bottom: 0, right: 0, width: 20, height: 20, borderRadius: 10, backgroundColor: "#2E7D32", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFF" },
  userName: { fontSize: 18, fontWeight: "700", color: "#212121" },
  userSub: { fontSize: 12, color: "#2E7D32", fontWeight: "600" },
  tierBadge: { backgroundColor: "#FFF9C4", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start", marginTop: 4 },
  tierText: { fontSize: 11, fontWeight: "700", color: "#F57F17" },
  statsRow: { flexDirection: "row", backgroundColor: "#FFF", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: "#E0E0E0" },
  statItem: { flex: 1, alignItems: "center", gap: 4 },
  statValue: { fontSize: 22, fontWeight: "800", color: "#1565C0" },
  statLabel: { fontSize: 11, color: "#757575", textAlign: "center" },
  menuCard: { backgroundColor: "#FFF", borderRadius: 16, borderWidth: 1, borderColor: "#E0E0E0" },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  menuDivider: { borderBottomWidth: 1, borderBottomColor: "#F5F5F5" },
  menuIconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: "#E3F2FD", alignItems: "center", justifyContent: "center" },
  menuLabel: { flex: 1, fontSize: 14, color: "#212121", fontWeight: "500" },
  menuBadge: { backgroundColor: "#E3F2FD", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  menuBadgeText: { fontSize: 11, color: "#1565C0", fontWeight: "700" },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, backgroundColor: "#FFF", borderRadius: 14, borderWidth: 1.5, borderColor: "#FFCDD2" },
  logoutText: { fontSize: 15, fontWeight: "700", color: "#E53935" },
  version: { fontSize: 12, color: "#BDBDBD", textAlign: "center", paddingBottom: 8 },
});
