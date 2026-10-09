import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';

const customer = AuthPalettes.customer;

export default function ProfileScreen() {
  const layout = useResponsiveLayout();
  const { user, handleLogout: logout } = useAuth();

  const handleLogout = () => {
    Alert.alert('Đăng xuất?', 'Bạn có chắc muốn thoát tài khoản?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Đăng xuất', style: 'destructive', onPress: logout },
    ]);
  };

  const items = [
    { icon: 'shield-checkmark', label: 'Phiếu bảo hành & Hồ sơ sửa chữa', badge: '3 phiếu' },
    { icon: 'card', label: 'Phương thức thanh toán', badge: null },
    { icon: 'notifications', label: 'Thông báo cứu hộ', badge: null },
    { icon: 'help-circle', label: 'Trợ giúp & Liên hệ', badge: null },
    { icon: 'document-text', label: 'Chính sách & Điều khoản', badge: null },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>FIX&GO · KHÁCH HÀNG</Text>
            <Text style={styles.headerTitle}>Tài khoản</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.userCard}
          onPress={() => router.push('/(customer)/account-info')}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Mở thông tin tài khoản"
        >
          <View style={styles.avatar}>
            {user?.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} contentFit="cover" />
            ) : (
              <Ionicons name="person" size={31} color={customer.accent} />
            )}
            <View style={styles.verifiedDot}><Ionicons name="checkmark" size={10} color="#FFFFFF" /></View>
          </View>
          <View style={styles.userCopy}>
            <Text style={styles.userName}>{user?.fullName ?? 'Khách hàng Fix&Go'}</Text>
            <View style={styles.verifiedLine}>
              <Ionicons name="shield-checkmark" size={14} color="#198754" />
              <Text style={styles.userSub}>Tài khoản đã xác thực</Text>
            </View>
            <View style={styles.tierBadge}><Text style={styles.tierText}>Thành viên Bạc</Text></View>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#98A2B3" />
        </TouchableOpacity>

        <View style={styles.statsCard}>
          {[{ label: 'Tổng cứu hộ', value: '8', icon: 'construct-outline' }, { label: 'Km đã cứu', value: '12.4', icon: 'navigate-outline' }, { label: 'Đánh giá TB', value: '4.8', icon: 'star' }].map((stat) => (
            <View key={stat.label} style={styles.statItem}>
              <Ionicons name={stat.icon as any} size={16} color={customer.accent} />
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionTitleRow}>
          <Text style={styles.sectionTitle}>Thiết lập & hỗ trợ</Text>
          <Text style={styles.sectionHint}>Tài khoản của bạn</Text>
        </View>
        <View style={styles.menuCard}>
          {items.map((item, index) => (
            <TouchableOpacity
              key={item.label}
              style={[styles.menuItem, index < items.length - 1 && styles.menuDivider]}
              onPress={() => Toast.show({ type: 'info', text1: item.label, text2: 'Tính năng sẽ có trong phiên bản tiếp theo' })}
              activeOpacity={0.75}
            >
              <View style={styles.menuIcon}><Ionicons name={item.icon as any} size={19} color={customer.accent} /></View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              {item.badge && <View style={styles.menuBadge}><Text style={styles.menuBadgeText}>{item.badge}</Text></View>}
              <Ionicons name="chevron-forward" size={18} color="#98A2B3" />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color="#D92D20" />
          <Text style={styles.logoutText}>Đăng xuất tài khoản</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: customer.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  headerTitle: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  userCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
  avatar: { width: 64, height: 64, borderRadius: 22, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  verifiedDot: { position: 'absolute', bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#198754', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  userCopy: { flex: 1, minWidth: 0, gap: 4 },
  userName: { color: '#172033', fontSize: 18, fontWeight: '900' },
  verifiedLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  userSub: { flexShrink: 1, color: '#198754', fontSize: 11, fontWeight: '700' },
  tierBadge: { alignSelf: 'flex-start', backgroundColor: '#FFF7ED', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  tierText: { color: '#B54708', fontSize: 10, fontWeight: '800' },
  statsCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 15, borderWidth: 1, borderColor: '#EEF2F6' },
  statItem: { flex: 1, alignItems: 'center', gap: 3, borderRightWidth: 1, borderRightColor: '#F1F5F9' },
  statValue: { color: customer.accent, fontSize: 20, fontWeight: '900' },
  statLabel: { color: '#98A2B3', fontSize: 10, textAlign: 'center', fontWeight: '700' },
  sectionTitleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900' },
  sectionHint: { color: '#98A2B3', fontSize: 11 },
  menuCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 14, paddingVertical: 13 },
  menuDivider: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  menuIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { flex: 1, color: '#344054', fontSize: 13, fontWeight: '700' },
  menuBadge: { backgroundColor: customer.soft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  menuBadgeText: { color: customer.accent, fontSize: 10, fontWeight: '800' },
  logoutButton: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1.5, borderColor: '#FECDCA' },
  logoutText: { color: '#D92D20', fontSize: 14, fontWeight: '800' },
});
