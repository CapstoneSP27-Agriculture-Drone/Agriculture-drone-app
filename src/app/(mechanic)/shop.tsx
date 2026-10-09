import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { formatVND } from '../../domain/money';
import { useAuth } from '../../stores/AuthContext';

const partnerPalette = AuthPalettes.partner;

export default function ShopOwnerScreen() {
  const layout = useResponsiveLayout();
  const { profile, stats } = useAuth();
  const shopName = profile?.shopName ?? 'Tiệm sửa xe Fix&Go';
  const showSoon = (label: string) => Toast.show({ type: 'info', text1: label, text2: 'Tính năng quản lý tiệm sẽ được mở rộng ở bản tiếp theo' });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.contentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={[styles.hero, { paddingHorizontal: layout.gutter }]}>
          <View style={styles.heroTop}><View style={styles.storeIcon}><Ionicons name="storefront" size={23} color={partnerPalette.accent} /></View><TouchableOpacity style={styles.settingsButton} onPress={() => showSoon('Cài đặt tiệm')}><Ionicons name="settings-outline" size={20} color="#FFFFFF" /></TouchableOpacity></View>
          <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC TIỆM</Text>
          <Text style={styles.shopName}>{shopName}</Text>
          <Text style={styles.heroSub}>Điều phối đội thợ và theo dõi hoạt động tiệm</Text>
          <View style={styles.statusRow}><View style={styles.statusDot} /><Text style={styles.statusText}>{profile?.verificationStatus === 'APPROVED' ? 'Tiệm đang hoạt động' : 'Hồ sơ đang chờ duyệt'}</Text><Ionicons name="chevron-forward" size={16} color="#DBEAFE" /></View>
        </View>

        <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Tổng quan hôm nay</Text><Text style={styles.sectionHint}>30/09/2026</Text></View>
        <View style={[styles.statsGrid, { paddingHorizontal: layout.gutter }, layout.isCompact && { flexDirection: 'column' }]}><View style={styles.statCard}><View style={styles.statIcon}><Ionicons name="cash-outline" size={18} color={partnerPalette.accent} /></View><Text style={styles.statLabel}>DOANH THU</Text><Text style={styles.statValue}>{formatVND(stats?.earnedToday ?? 1280000)}</Text><Text style={styles.statSub}>+8% so với hôm qua</Text></View><View style={styles.statCard}><View style={styles.statIcon}><Ionicons name="construct-outline" size={18} color={partnerPalette.accent} /></View><Text style={styles.statLabel}>ĐƠN HOÀN TẤT</Text><Text style={styles.statValue}>{stats?.completedToday ?? 12}</Text><Text style={styles.statSub}>2 đơn đang xử lý</Text></View></View>

        <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Quản lý tiệm</Text><Text style={styles.sectionHint}>Thao tác nhanh</Text></View>
        <View style={[styles.actionGrid, { paddingHorizontal: layout.gutter, gap: layout.gridGap }]}>{[
          { icon: 'people-outline', title: 'Đội thợ', sub: '4 thành viên', color: '#2563EB' },
          { icon: 'briefcase-outline', title: 'Dịch vụ', sub: '8 dịch vụ đang nhận', color: '#7C3AED' },
          { icon: 'calendar-outline', title: 'Lịch làm việc', sub: 'Xem ca trực hôm nay', color: '#0891B2' },
          { icon: 'document-text-outline', title: 'Báo cáo', sub: 'Doanh thu & đơn hàng', color: '#EA580C' },
        ].map((action) => <TouchableOpacity key={action.title} style={[styles.actionCard, { width: layout.cardWidth }]} onPress={() => showSoon(action.title)} activeOpacity={0.8}><View style={[styles.actionIcon, { backgroundColor: `${action.color}14` }]}><Ionicons name={action.icon as any} size={21} color={action.color} /></View><Text style={styles.actionTitle}>{action.title}</Text><Text style={styles.actionSub}>{action.sub}</Text><Ionicons name="chevron-forward" size={16} color="#98A2B3" /></TouchableOpacity>)}</View>

        <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Đơn đang xử lý</Text><Text style={styles.sectionHint}>Xem tất cả</Text></View>
        <View style={[styles.jobCard, { marginHorizontal: layout.gutter }]}><View style={styles.jobIcon}><Ionicons name="warning-outline" size={20} color="#FFFFFF" /></View><View style={styles.jobCopy}><View style={styles.jobTitleRow}><Text style={styles.jobTitle}>Vá lốp lưu động</Text><View style={styles.urgent}><Text style={styles.urgentText}>KHẨN CẤP</Text></View></View><Text style={styles.jobAddress}>242 Cống Quỳnh, Q.1 · #HG-9021</Text><Text style={styles.jobSub}>Đang chờ thợ trong đội xác nhận</Text></View><Ionicons name="chevron-forward" size={18} color="#98A2B3" /></View>
      </ScrollView>
      <PartnerBottomNav active="home" homeRoute="/(mechanic)/shop" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingBottom: 20, gap: 14 },
  hero: { backgroundColor: partnerPalette.accent, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 18, gap: 5 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  storeIcon: { width: 43, height: 43, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  settingsButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: '#DBEAFE', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  shopName: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
  heroSub: { color: 'rgba(255,255,255,0.78)', fontSize: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#6EE7B7' },
  statusText: { flex: 1, color: '#DBEAFE', fontSize: 11, fontWeight: '700' },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 3 },
  sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900' },
  sectionHint: { color: '#98A2B3', fontSize: 11, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  statCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#EEF2F6', gap: 4 },
  statIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  statLabel: { color: '#98A2B3', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  statValue: { color: '#172033', fontSize: 18, fontWeight: '900' },
  statSub: { color: '#067647', fontSize: 10, fontWeight: '700' },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  actionCard: { width: '48.2%', minHeight: 112, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#EEF2F6' },
  actionIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  actionTitle: { color: '#344054', fontSize: 13, fontWeight: '900' },
  actionSub: { color: '#98A2B3', fontSize: 10, marginTop: 3 },
  jobCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, padding: 13, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: partnerPalette.border },
  jobIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: partnerPalette.accent, alignItems: 'center', justifyContent: 'center' },
  jobCopy: { flex: 1, gap: 3 },
  jobTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  jobTitle: { color: '#172033', fontSize: 13, fontWeight: '900' },
  urgent: { backgroundColor: '#FEF3F2', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 3 },
  urgentText: { color: '#D92D20', fontSize: 8, fontWeight: '900' },
  jobAddress: { color: '#667085', fontSize: 11 },
  jobSub: { color: partnerPalette.accent, fontSize: 10, fontWeight: '700' },
});
