import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { usePartnerPolling } from '../../hooks/use-partner-polling';
import { formatVND } from '../../domain/money';
import { useAuth } from '../../stores/AuthContext';

const partnerPalette = AuthPalettes.partner;

export default function PartnerIncomeScreen() {
  const layout = useResponsiveLayout();
  const { stats } = useAuth();
  usePartnerPolling(10000);
  const earnedToday = stats?.earnedToday ?? 0;
  const completedToday = stats?.completedToday ?? 0;
  const today = new Date().toLocaleDateString('vi-VN', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text>
            <Text style={styles.title}>Thu nhập</Text>
            <Text style={styles.subtitle}>Tổng hợp từ các đơn đã hoàn tất</Text>
          </View>
        </View>

        <View style={styles.balanceCard}>
          <View style={styles.balanceTop}>
            <View style={styles.balanceIcon}><Ionicons name="wallet" size={22} color={partnerPalette.accent} /></View>
            <View><Text style={styles.balanceLabel}>THU NHẬP HÔM NAY</Text><Text style={styles.balanceDate}>{today}</Text></View>
          </View>
          <Text style={styles.balanceValue}>{formatVND(earnedToday)}</Text>
          <View style={styles.balanceFooter}>
            <Text style={styles.balanceMeta}>{completedToday} cuốc đã hoàn tất</Text>
          </View>
        </View>

        <View style={[styles.statsRow, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={styles.statCard}><Text style={styles.statLabel}>TỔNG CUỐC</Text><Text style={styles.statValue}>{stats?.completedTotal ?? 0}</Text><Text style={styles.statSub}>từ trước đến nay</Text></View>
          <View style={styles.statCard}><Text style={styles.statLabel}>TRUNG BÌNH/CUỐC HÔM NAY</Text><Text style={styles.statValue}>{completedToday > 0 ? formatVND(Math.round(earnedToday / completedToday)) : '—'}</Text><Text style={styles.statSub}>chưa gồm tiền công thêm</Text></View>
        </View>

        <View style={styles.emptyCard}>
          <Ionicons name="bar-chart-outline" size={32} color="#5F6B7A" />
          <Text style={styles.emptyTitle}>Chưa có lịch sử chi tiết</Text>
          <Text style={styles.emptyText}>Hiện app hiển thị tổng thu nhập và số cuốc đã hoàn tất. Biểu đồ và lịch sử từng cuốc sẽ có ở bản cập nhật sau.</Text>
        </View>
      </ScrollView>
      <PartnerBottomNav active="income" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  eyebrow: { color: partnerPalette.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  subtitle: { color: '#667085', fontSize: 12, marginTop: 4 },
  balanceCard: { backgroundColor: partnerPalette.accent, borderRadius: 20, padding: 18, gap: 12, shadowColor: partnerPalette.accent, shadowOpacity: 0.22, shadowRadius: 12, elevation: 5 },
  balanceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  balanceIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  balanceLabel: { color: '#DBEAFE', fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  balanceDate: { color: 'rgba(255,255,255,0.72)', fontSize: 12, marginTop: 2 },
  balanceValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', letterSpacing: -0.6 },
  balanceFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  balanceMeta: { color: '#DBEAFE', fontSize: 12, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#EEF2F6', gap: 4 },
  statLabel: { color: '#5F6B7A', fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  statValue: { color: '#172033', fontSize: 19, fontWeight: '900' },
  statSub: { color: '#5F6B7A', fontSize: 12 },
  emptyCard: { alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 22, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D0D5DD' },
  emptyTitle: { color: '#172033', fontSize: 15, fontWeight: '900' },
  emptyText: { color: '#667085', fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
