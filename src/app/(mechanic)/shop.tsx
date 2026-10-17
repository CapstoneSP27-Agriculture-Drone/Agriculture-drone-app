import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { usePartnerPolling } from '../../hooks/use-partner-polling';
import { formatVND } from '../../domain/money';
import { PARTNER_ORDER_STATUS_LABEL } from '../../domain/status';
import { useAuth } from '../../stores/AuthContext';
import { ShopStaffSection } from '../../components/ShopStaffSection';
import { devApproveMyKyc } from '../../api/partner';

const partnerPalette = AuthPalettes.partner;

export default function ShopOwnerScreen() {
  const layout = useResponsiveLayout();
  const { profile, stats, jobs, refreshPartner } = useAuth();
  const [approvingKyc, setApprovingKyc] = useState(false);
  usePartnerPolling();
  const shopName = profile?.shopName ?? 'Tiệm sửa xe';
  const isKycUnapproved = !!profile && profile.verificationStatus !== 'APPROVED';
  const needsDocuments = isKycUnapproved && (profile.verificationStatus === 'REJECTED' || (profile.documents?.length ?? 0) < 3);
  const statusLabel = profile?.verificationStatus === 'APPROVED'
    ? 'Tiệm đang hoạt động'
    : profile?.verificationStatus === 'REJECTED'
      ? 'Hồ sơ KYC chưa đạt — cần gửi lại giấy tờ'
      : 'Hồ sơ đang chờ duyệt';

  const handleQuickApproveKyc = async () => {
    if (approvingKyc) return;
    setApprovingKyc(true);
    try {
      await devApproveMyKyc();
      await refreshPartner();
      Toast.show({ type: 'success', text1: 'Đã duyệt KYC thành công!', text2: 'Tiệm sửa xe đã kích hoạt hoạt động.' });
    } catch (e: unknown) {
      Toast.show({ type: 'error', text1: 'Không duyệt nhanh được KYC', text2: e instanceof Error ? e.message : '' });
    } finally {
      setApprovingKyc(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.contentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={[styles.hero, { paddingHorizontal: layout.gutter }]}>
          <View style={styles.heroTop}><View style={styles.storeIcon}><Ionicons name="storefront" size={23} color={partnerPalette.accent} /></View></View>
          <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC TIỆM</Text>
          <Text style={styles.shopName}>{shopName}</Text>
          <View style={styles.statusRow}><View style={[styles.statusDot, profile?.verificationStatus === 'REJECTED' && { backgroundColor: '#FCA5A5' }]} /><Text style={styles.statusText}>{statusLabel}</Text></View>
        </View>

        {isKycUnapproved && (
          <TouchableOpacity
            style={[styles.jobCard, { marginHorizontal: layout.gutter, backgroundColor: '#157347', borderColor: '#157347', justifyContent: 'center' }]}
            onPress={handleQuickApproveKyc}
            disabled={approvingKyc}
            accessibilityRole="button"
            activeOpacity={0.85}
          >
            <Ionicons name="flash" size={20} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
              {approvingKyc ? 'Đang duyệt KYC...' : '⚡ Tự duyệt nhanh KYC (Chế độ Test)'}
            </Text>
          </TouchableOpacity>
        )}

        {needsDocuments && (
          <TouchableOpacity
            style={[styles.jobCard, { marginHorizontal: layout.gutter, backgroundColor: partnerPalette.accent, borderColor: partnerPalette.accent }]}
            onPress={() => router.push('/(mechanic)/documents')}
            accessibilityRole="button"
            activeOpacity={0.85}
          >
            <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
              {profile?.verificationStatus === 'REJECTED' ? 'Gửi lại giấy tờ KYC' : 'Bổ sung giấy tờ KYC'}
            </Text>
          </TouchableOpacity>
        )}

        <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Tổng quan hôm nay</Text></View>
        <View style={[styles.statsGrid, { paddingHorizontal: layout.gutter }, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={styles.statCard}><View style={styles.statIcon}><Ionicons name="cash-outline" size={18} color={partnerPalette.accent} /></View><Text style={styles.statLabel}>DOANH THU</Text><Text style={styles.statValue}>{formatVND(stats?.earnedToday ?? 0)}</Text></View>
          <View style={styles.statCard}><View style={styles.statIcon}><Ionicons name="construct-outline" size={18} color={partnerPalette.accent} /></View><Text style={styles.statLabel}>ĐƠN HOÀN TẤT</Text><Text style={styles.statValue}>{stats?.completedToday ?? 0}</Text><Text style={styles.statSub}>{stats?.activeJobs ?? 0} đơn đang xử lý</Text></View>
        </View>

        <View style={{ marginHorizontal: layout.gutter }}><ShopStaffSection approved={profile?.verificationStatus === 'APPROVED'} /></View>

        <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Đơn đang xử lý</Text></View>
        {jobs.length === 0 ? (
          <View style={[styles.jobCard, { marginHorizontal: layout.gutter }]}><View style={styles.jobCopy}><Text style={styles.jobSub}>Hiện chưa có đơn nào đang xử lý.</Text></View></View>
        ) : jobs.map((job) => (
          <TouchableOpacity key={job.assignmentId} style={[styles.jobCard, { marginHorizontal: layout.gutter }]} activeOpacity={0.85}>
            <View style={styles.jobIcon}><Ionicons name="construct-outline" size={20} color="#FFFFFF" /></View>
            <View style={styles.jobCopy}>
              <View style={styles.jobTitleRow}><Text style={styles.jobTitle}>{job.serviceName}</Text></View>
              <Text style={styles.jobAddress}>{job.addressText} · {job.orderCode}</Text>
              <Text style={styles.jobSub}>{PARTNER_ORDER_STATUS_LABEL[job.orderStatus] ?? job.orderStatus}</Text>
            </View>
          </TouchableOpacity>
        ))}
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
  eyebrow: { color: '#DBEAFE', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  shopName: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
  heroSub: { color: 'rgba(255,255,255,0.78)', fontSize: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#6EE7B7' },
  statusText: { flex: 1, color: '#DBEAFE', fontSize: 12, fontWeight: '700' },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 3 },
  sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900' },
  sectionHint: { color: '#5F6B7A', fontSize: 12, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  statCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#EEF2F6', gap: 4 },
  statIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  statLabel: { color: '#5F6B7A', fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  statValue: { color: '#172033', fontSize: 18, fontWeight: '900' },
  statSub: { color: '#067647', fontSize: 12, fontWeight: '700' },
  jobCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, padding: 13, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: partnerPalette.border },
  jobIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: partnerPalette.accent, alignItems: 'center', justifyContent: 'center' },
  jobCopy: { flex: 1, gap: 3 },
  jobTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  jobTitle: { color: '#172033', fontSize: 13, fontWeight: '900' },
  jobAddress: { color: '#667085', fontSize: 12 },
  jobSub: { color: partnerPalette.accent, fontSize: 12, fontWeight: '700' },
});
