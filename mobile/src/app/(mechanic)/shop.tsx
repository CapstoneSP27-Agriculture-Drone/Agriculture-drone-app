import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { ActiveOrderBanner } from '../../components/ActiveOrderBanner';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { usePartnerPolling } from '../../hooks/use-partner-polling';
import { formatVND } from '../../domain/money';
import { isTerminal } from '../../domain/status';
import { mechanicRouteFor } from '../../domain/order-route';
import { confirmPayment, getOrder } from '../../api/orders';
import { Offer, PendingCollection, startChecking } from '../../api/partner';
import { useAuth } from '../../stores/AuthContext';
import { ShopStaffSection } from '../../components/ShopStaffSection';

const partnerPalette = AuthPalettes.partner;

export default function ShopOwnerScreen() {
  const layout = useResponsiveLayout();
  const { profile, stats, jobs, pendingCollections, refreshPartner, setActiveOrder } = useAuth();
  const [openingJobId, setOpeningJobId] = useState<string | null>(null);
  const [confirmingCollectionId, setConfirmingCollectionId] = useState<string | null>(null);
  usePartnerPolling();

  useFocusEffect(
    useCallback(() => {
      void refreshPartner();
    }, [refreshPartner])
  );

  const activeJobs = jobs.filter((j) => !isTerminal(j.orderStatus));
  const shopName = profile?.shopName ?? 'Tiệm sửa xe';
  const needsDocuments = !!profile && profile.verificationStatus !== 'APPROVED' && (profile.verificationStatus === 'REJECTED' || (profile.documents?.length ?? 0) < 3);
  const statusLabel = profile?.verificationStatus === 'APPROVED'
    ? 'Tiệm đang hoạt động'
    : profile?.verificationStatus === 'REJECTED'
      ? 'Hồ sơ KYC chưa đạt — cần gửi lại giấy tờ'
      : 'Hồ sơ đang chờ duyệt';

  const handleOpenJob = async (job: Offer) => {
    if (openingJobId) return;
    setOpeningJobId(job.orderId);
    try {
      let order = await getOrder(job.orderId);
      if (order.status === 'ARRIVED') {
        order = await startChecking(order.id);
      }
      setActiveOrder(order);
      const target = mechanicRouteFor(order.status);
      if (target) {
        router.push({ pathname: target, params: { orderId: order.id } });
      }
    } catch (e: unknown) {
      Toast.show({
        type: 'error',
        text1: 'Không mở được đơn',
        text2: e instanceof Error ? e.message : 'Vui lòng thử lại.',
      });
    } finally {
      setOpeningJobId(null);
    }
  };

  const handleConfirmCollection = async (item: PendingCollection) => {
    if (confirmingCollectionId) return;
    setConfirmingCollectionId(item.orderId);
    try {
      await confirmPayment(item.orderId);
      Toast.show({
        type: 'success',
        text1: 'Đã xác nhận thu phí kiểm tra',
        text2: `Đã thu ${formatVND(item.amount)} tiền mặt từ khách.`,
      });
      await refreshPartner();
    } catch (e: unknown) {
      Toast.show({
        type: 'error',
        text1: 'Xác nhận thất bại',
        text2: e instanceof Error ? e.message : 'Vui lòng thử lại sau.',
      });
    } finally {
      setConfirmingCollectionId(null);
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

        {/* Cần xác nhận thu phí kiểm tra (khi khách từ chối báo giá) */}
        {pendingCollections.length > 0 && (
          <View style={{ marginHorizontal: layout.gutter, gap: 10 }}>
            {pendingCollections.map((item) => {
              const isConfirming = confirmingCollectionId === item.orderId;
              return (
                <View key={item.orderId} style={styles.pendingCollectionCard}>
                  <View style={styles.pendingCollectionHeader}>
                    <View style={styles.pendingCollectionIconBox}>
                      <Ionicons name="warning" size={22} color="#D97706" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pendingCollectionTitle}>
                        Cần xác nhận thu phí {formatVND(item.amount)}
                      </Text>
                      <Text style={styles.pendingCollectionSub}>
                        Đơn #{item.orderCode} · {item.cancellationReason ?? 'Khách từ chối báo giá'}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.pendingCollectionHint}>
                    Đơn đã bị hủy do khách từ chối báo giá. Vui lòng nhận {formatVND(item.amount)} tiền mặt từ khách và bấm xác nhận để hoàn tất cuốc.
                  </Text>
                  <TouchableOpacity
                    style={[styles.pendingCollectionBtn, isConfirming && styles.pendingCollectionBtnDisabled]}
                    onPress={() => handleConfirmCollection(item)}
                    disabled={isConfirming}
                    activeOpacity={0.85}
                  >
                    {isConfirming ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="cash-outline" size={18} color="#FFFFFF" />
                        <Text style={styles.pendingCollectionBtnText}>
                          Xác nhận đã thu {formatVND(item.amount)}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}

        {activeJobs.length > 0 && (
          <View style={{ marginHorizontal: layout.gutter, gap: 10 }}>
            {activeJobs.map((job) => (
              <ActiveOrderBanner
                key={job.assignmentId}
                variant="partner"
                orderCode={job.orderCode}
                status={job.orderStatus}
                serviceName={job.serviceName}
                counterpartName={job.contactName}
                addressText={job.addressText}
                photoUrls={job.photoUrls}
                loading={openingJobId === job.orderId}
                onPress={() => handleOpenJob(job)}
              />
            ))}
          </View>
        )}

        <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Tổng quan hôm nay</Text></View>
        <View style={[styles.statsGrid, { paddingHorizontal: layout.gutter }, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={styles.statCard}><View style={styles.statIcon}><Ionicons name="cash-outline" size={18} color={partnerPalette.accent} /></View><Text style={styles.statLabel}>DOANH THU</Text><Text style={styles.statValue}>{formatVND(stats?.earnedToday ?? 0)}</Text></View>
          <View style={styles.statCard}><View style={styles.statIcon}><Ionicons name="construct-outline" size={18} color={partnerPalette.accent} /></View><Text style={styles.statLabel}>ĐƠN HOÀN TẤT</Text><Text style={styles.statValue}>{stats?.completedToday ?? 0}</Text><Text style={styles.statSub}>{stats?.activeJobs ?? 0} đơn đang xử lý</Text></View>
        </View>

        <View style={{ marginHorizontal: layout.gutter }}><ShopStaffSection approved={profile?.verificationStatus === 'APPROVED'} /></View>

        {activeJobs.length === 0 && (
          <>
            <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}><Text style={styles.sectionTitle}>Đơn đang xử lý</Text></View>
            <View style={[styles.jobCard, { marginHorizontal: layout.gutter }]}><View style={styles.jobCopy}><Text style={styles.jobSub}>Hiện chưa có đơn nào đang xử lý.</Text></View></View>
          </>
        )}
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
  pendingCollectionCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    shadowColor: '#D97706',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  pendingCollectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pendingCollectionIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingCollectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#92400E',
  },
  pendingCollectionSub: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
  },
  pendingCollectionHint: {
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
  },
  pendingCollectionBtn: {
    height: 48,
    backgroundColor: '#D97706',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pendingCollectionBtnDisabled: {
    backgroundColor: '#FBBF24',
  },
  pendingCollectionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
