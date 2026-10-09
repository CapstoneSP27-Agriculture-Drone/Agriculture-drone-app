import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { formatVND } from '../../domain/money';
import { useAuth } from '../../stores/AuthContext';

const partnerPalette = AuthPalettes.partner;

const DEMO_TRANSACTIONS = [
  { service: 'Vá lốp lưu động', code: '#HG-9021', amount: 120000, time: 'Hôm nay · 10:24', icon: 'disc-outline' },
  { service: 'Kích bình ắc quy', code: '#HG-8974', amount: 95000, time: 'Hôm nay · 08:42', icon: 'battery-charging-outline' },
  { service: 'Thay ruột xe', code: '#HG-8918', amount: 180000, time: 'Hôm qua · 19:10', icon: 'construct-outline' },
];

export default function PartnerIncomeScreen() {
  const layout = useResponsiveLayout();
  const { stats } = useAuth();
  const earnedToday = stats?.earnedToday ?? 480000;
  const completedToday = stats?.completedToday ?? 6;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text>
            <Text style={styles.title}>Thu nhập</Text>
            <Text style={styles.subtitle}>Theo dõi nhịp nhận đơn của bạn</Text>
          </View>
          <TouchableOpacity style={styles.headerButton}><Ionicons name="download-outline" size={20} color={partnerPalette.accent} /></TouchableOpacity>
        </View>

        <View style={styles.balanceCard}>
          <View style={styles.balanceTop}>
            <View style={styles.balanceIcon}><Ionicons name="wallet" size={22} color={partnerPalette.accent} /></View>
            <View><Text style={styles.balanceLabel}>THU NHẬP HÔM NAY</Text><Text style={styles.balanceDate}>30 tháng 9, 2026</Text></View>
          </View>
          <Text style={styles.balanceValue}>{formatVND(earnedToday)}</Text>
          <View style={styles.balanceFooter}>
            <Text style={styles.balanceMeta}>{completedToday} cuốc đã hoàn tất</Text>
            <View style={styles.upPill}><Ionicons name="trending-up" size={13} color="#067647" /><Text style={styles.upText}>+12% so với hôm qua</Text></View>
          </View>
        </View>

        <View style={[styles.statsRow, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={styles.statCard}><Text style={styles.statLabel}>TỔNG CUỐC</Text><Text style={styles.statValue}>{stats?.completedTotal ?? 98}</Text><Text style={styles.statSub}>từ trước đến nay</Text></View>
          <View style={styles.statCard}><Text style={styles.statLabel}>TRUNG BÌNH/CUỐC</Text><Text style={styles.statValue}>{formatVND(Math.round(earnedToday / Math.max(completedToday, 1)))}</Text><Text style={styles.statSub}>chưa gồm tiền công thêm</Text></View>
        </View>

        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Thu nhập 7 ngày</Text><Text style={styles.sectionHint}>Tuần này</Text></View>
        <View style={styles.chartCard}>
          <View style={styles.chartBars}>
            {[{ day: 'T2', value: 0.5 }, { day: 'T3', value: 0.72 }, { day: 'T4', value: 0.42 }, { day: 'T5', value: 0.84 }, { day: 'T6', value: 0.65 }, { day: 'T7', value: 1 }, { day: 'CN', value: 0.25 }].map((bar) => (
              <View key={bar.day} style={styles.barColumn}>
                <View style={styles.barTrack}><View style={[styles.bar, { height: `${bar.value * 100}%` }]} /></View>
                <Text style={styles.dayLabel}>{bar.day}</Text>
              </View>
            ))}
          </View>
          <View style={styles.chartLegend}><View style={styles.legendDot} /><Text style={styles.legendText}>Doanh thu dự kiến theo đơn hoàn tất</Text></View>
        </View>

        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Giao dịch gần đây</Text><Text style={styles.sectionHint}>{DEMO_TRANSACTIONS.length} đơn</Text></View>
        <View style={styles.transactionCard}>
          {DEMO_TRANSACTIONS.map((transaction, index) => (
            <View key={transaction.code} style={[styles.transaction, index < DEMO_TRANSACTIONS.length - 1 && styles.transactionDivider]}>
              <View style={styles.transactionIcon}><Ionicons name={transaction.icon as any} size={19} color={partnerPalette.accent} /></View>
              <View style={styles.transactionCopy}><Text style={styles.transactionName}>{transaction.service}</Text><Text style={styles.transactionMeta}>{transaction.code} · {transaction.time}</Text></View>
              <Text style={styles.transactionAmount}>+{formatVND(transaction.amount)}</Text>
            </View>
          ))}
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
  eyebrow: { color: partnerPalette.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  subtitle: { color: '#667085', fontSize: 12, marginTop: 4 },
  headerButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center' },
  balanceCard: { backgroundColor: partnerPalette.accent, borderRadius: 20, padding: 18, gap: 12, shadowColor: partnerPalette.accent, shadowOpacity: 0.22, shadowRadius: 12, elevation: 5 },
  balanceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  balanceIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  balanceLabel: { color: '#DBEAFE', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  balanceDate: { color: 'rgba(255,255,255,0.72)', fontSize: 11, marginTop: 2 },
  balanceValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', letterSpacing: -0.6 },
  balanceFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  balanceMeta: { color: '#DBEAFE', fontSize: 12, fontWeight: '700' },
  upPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#D1FAE5', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 5 },
  upText: { color: '#067647', fontSize: 10, fontWeight: '800' },
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#EEF2F6', gap: 4 },
  statLabel: { color: '#98A2B3', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  statValue: { color: '#172033', fontSize: 19, fontWeight: '900' },
  statSub: { color: '#98A2B3', fontSize: 10 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900' },
  sectionHint: { color: '#98A2B3', fontSize: 11, fontWeight: '700' },
  chartCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#EEF2F6', gap: 13 },
  chartBars: { height: 130, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', gap: 8 },
  barColumn: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 7 },
  barTrack: { width: 18, height: 102, backgroundColor: '#EFF6FF', borderRadius: 10, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: 10, backgroundColor: partnerPalette.accent },
  dayLabel: { color: '#98A2B3', fontSize: 10, fontWeight: '700' },
  chartLegend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: partnerPalette.accent },
  legendText: { color: '#667085', fontSize: 11 },
  transactionCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', overflow: 'hidden' },
  transaction: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  transactionDivider: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  transactionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center' },
  transactionCopy: { flex: 1, gap: 3 },
  transactionName: { color: '#344054', fontSize: 13, fontWeight: '800' },
  transactionMeta: { color: '#98A2B3', fontSize: 10 },
  transactionAmount: { color: '#067647', fontSize: 12, fontWeight: '900' },
});
