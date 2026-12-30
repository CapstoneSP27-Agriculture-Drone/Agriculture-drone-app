import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  extractApiErrorMessage,
  fetchDroneEligibility,
  fetchMyPartnerProfile,
  type DroneCropType,
  type DroneResponse,
  type DroneStateLabel,
} from '../../api/partner';
import { AgriColors } from '../../constants/theme';
import { confirm, toast } from '../../ui/feedback';
import { UI } from '../../ui/tokens';

type FilterTab = 'ALL' | DroneStateLabel;

const FILTER_TABS: ReadonlyArray<{ key: FilterTab; label: string }> = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'APPROVED', label: 'Đã duyệt' },
  { key: 'SUBMITTED', label: 'Chờ duyệt' },
  { key: 'DOC_REJECTED', label: 'Từ chối' },
  { key: 'INACTIVE', label: 'Ngừng hoạt động' },
];

const CROP_LABEL: Record<DroneCropType, string> = {
  RICE: 'Lúa',
  DURIAN: 'Sầu riêng',
  MANGO: 'Xoài',
};

function droneStatusBadgeMeta(state: DroneStateLabel, expiredLicense = false) {
  if (expiredLicense) {
    return {
      label: 'Hết giấy phép',
      bg: '#FEE2E2',
      border: '#FCA5A5',
      text: '#B91C1C',
    };
  }
  switch (state) {
    case 'APPROVED':
      return {
        label: 'Đã duyệt',
        bg: '#F0FDFA',
        border: '#2DD4BF',
        text: '#0F766E',
      };
    case 'DOC_REJECTED':
      return {
        label: 'Từ chối hồ sơ',
        bg: '#FEE2E2',
        border: '#FCA5A5',
        text: '#B91C1C',
      };
    case 'INACTIVE':
      return {
        label: 'Ngừng hoạt động',
        bg: '#F3F4F6',
        border: '#D1D5DB',
        text: '#4B5563',
      };
    default:
      return {
        label: 'Đang chờ duyệt',
        bg: '#FEF3C7',
        border: '#FDE68A',
        text: '#B45309',
      };
  }
}

export default function PartnerDroneListScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>('ALL');

  const profileQuery = useQuery({
    queryKey: ['partner-me'],
    queryFn: fetchMyPartnerProfile,
    retry: false,
  });

  const partner = profileQuery.data;
  const allDrones = partner?.drones ?? [];

  const filteredDrones = useMemo(() => {
    if (filter === 'ALL') return allDrones;
    return allDrones.filter((d) => d.stateLabel === filter);
  }, [allDrones, filter]);

  const handleAddDrone = async () => {
    try {
      const elig = await fetchDroneEligibility();
      if (elig.eligible) {
        router.push('/partner/drone-form' as never);
        return;
      }
      if (elig.code === 'KYC_REQUIRED') {
        const go = await confirm({
          variant: 'warning',
          title: 'Cần xác thực danh tính (KYC)',
          message:
            elig.message ||
            'Bạn cần hoàn tất và được duyệt KYC trước khi thêm máy bay.',
          cancelText: 'Để sau',
          confirmText: 'Xác thực KYC ngay',
        });
        if (go) router.push('/kyc' as never);
        return;
      }
      if (elig.code === 'PARTNER_PROFILE_REQUIRED' || elig.code === 'PARTNER_PROFILE_REJECTED') {
        const isRejected = elig.code === 'PARTNER_PROFILE_REJECTED';
        const reasonLine = elig.reason ? `\n\nLý do từ chối: ${elig.reason}` : '';
        const go = await confirm({
          variant: isRejected ? 'danger' : 'warning',
          title: isRejected ? 'Hồ sơ bay bị từ chối' : 'Cần nộp hồ sơ bay trước',
          message: `${elig.message || 'Vui lòng hoàn tất hồ sơ bay trước khi thêm máy bay.'}${reasonLine}`,
          cancelText: 'Đóng',
          confirmText: isRejected ? 'Sửa hồ sơ bay' : 'Nộp hồ sơ bay',
        });
        if (go) router.push('/partner/flight-profile' as never);
        return;
      }
      toast.error('Chưa thể thêm máy bay', elig.message || 'Tài khoản chưa đủ điều kiện.');
    } catch (err) {
      toast.error('Không kiểm tra được điều kiện', extractApiErrorMessage(err));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={() => router.back()}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={UI.color.text} />
        </Pressable>

        <Text style={styles.topBarTitle} numberOfLines={1}>
          Danh sách máy bay ({allDrones.length})
        </Text>

        {allDrones.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Thêm máy bay mới"
            onPress={handleAddDrone}
            style={styles.addHeaderBtn}
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
      </View>

      {/* Thanh lọc theo trạng thái duyệt */}
      <View style={styles.filterBarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.key;
            const count =
              tab.key === 'ALL'
                ? allDrones.length
                : allDrones.filter((d) => d.stateLabel === tab.key).length;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setFilter(tab.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {tab.label} ({count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {profileQuery.isLoading && !partner ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={AgriColors.primary} />
          <Text style={styles.centerSub}>Đang tải danh sách máy bay...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={profileQuery.isRefetching}
              onRefresh={() => void profileQuery.refetch()}
              tintColor={AgriColors.primary}
              colors={[AgriColors.primary]}
            />
          }
        >
          <View style={styles.container}>
            {filteredDrones.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="airplane-outline" size={32} color={AgriColors.primary} />
                </View>
                <Text style={styles.emptyTitle}>
                  {allDrones.length === 0
                    ? 'Chưa có máy bay nào được đăng ký'
                    : 'Không có máy bay ở trạng thái này'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {allDrones.length === 0
                    ? 'Khai báo số sê-ri, giấy chứng nhận đăng ký và thông số phun để gửi quản trị viên phê duyệt.'
                    : 'Thử chọn bộ lọc trạng thái khác ở phía trên.'}
                </Text>
                {allDrones.length === 0 ? (
                  <Pressable onPress={handleAddDrone} style={styles.primaryBtn}>
                    <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Thêm máy bay đầu tiên</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              filteredDrones.map((drone) => (
                <DroneCardItem
                  key={drone.id}
                  drone={drone}
                  onEdit={() => router.push(`/partner/drone-form?id=${drone.id}` as never)}
                />
              ))
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function DroneCardItem({
  drone,
  onEdit,
}: {
  drone: DroneResponse;
  onEdit: () => void;
}) {
  const isExpiredLicense =
    drone.inactiveReason === 'REGISTRATION_EXPIRED' ||
    (drone.stateLabel === 'INACTIVE' && drone.expired);
  const badge = droneStatusBadgeMeta(drone.stateLabel, isExpiredLicense);
  const isRejected = drone.stateLabel === 'DOC_REJECTED';

  return (
    <View style={[styles.card, isRejected && styles.cardRejected]}>
      <View style={styles.cardTopRow}>
        <View style={styles.thumbBox}>
          {drone.imageUrl ? (
            <Image source={{ uri: drone.imageUrl }} style={styles.thumbImg} resizeMode="contain" />
          ) : (
            <Ionicons name="hardware-chip-outline" size={26} color={AgriColors.primary} />
          )}
        </View>

        <View style={styles.cardHeaderInfo}>
          <View style={styles.titleBadgeRow}>
            <Text style={styles.droneTitle} numberOfLines={1}>
              {drone.brand} {drone.modelName}
            </Text>
            <View
              style={[
                styles.badgePill,
                { backgroundColor: badge.bg, borderColor: badge.border },
              ]}
            >
              <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
            </View>
          </View>

          <Text style={styles.metaLine} numberOfLines={1}>
            Số sê-ri: <Text style={styles.metaStrong}>{drone.serialNumber}</Text>
          </Text>
          <Text style={styles.metaLine} numberOfLines={1}>
            Số đăng ký: <Text style={styles.metaStrong}>{drone.registrationNo || '—'}</Text>
            {drone.registrationExpiryDate ? ` • Hạn: ${drone.registrationExpiryDate}` : ''}
          </Text>
        </View>
      </View>

      {/* Thông số kỹ thuật */}
      <View style={styles.specsGrid}>
        <View style={styles.specCell}>
          <Text style={styles.specValue}>{drone.maxTakeoffWeightKg ?? '--'} kg</Text>
          <Text style={styles.specLabel}>KL cất cánh</Text>
        </View>
        <View style={styles.specCell}>
          <Text style={styles.specValue}>{drone.tankCapacityL ?? '--'} L</Text>
          <Text style={styles.specLabel}>Dung tích bình</Text>
        </View>
        <View style={styles.specCell}>
          <Text style={styles.specValue}>{drone.swathWidthM ?? '--'} m</Text>
          <Text style={styles.specLabel}>Bề rộng phun</Text>
        </View>
        <View style={styles.specCell}>
          <Text style={styles.specValue}>{drone.productivityHaPerHour ?? '--'} ha/giờ</Text>
          <Text style={styles.specLabel}>Năng suất</Text>
        </View>
      </View>

      {/* Cây trồng phun được */}
      {drone.crops && drone.crops.length > 0 ? (
        <View style={styles.cropChipsWrap}>
          {drone.crops.map((c) => {
            const cBadge = droneStatusBadgeMeta(c.state);
            const hrs = c.hoursPerHa != null ? ` (~${c.hoursPerHa} giờ/ha)` : '';
            return (
              <View
                key={c.cropType}
                style={[
                  styles.cropChip,
                  { backgroundColor: cBadge.bg, borderColor: cBadge.border },
                ]}
              >
                <Text style={[styles.cropChipText, { color: cBadge.text }]}>
                  {CROP_LABEL[c.cropType] ?? c.cropType}: {c.productivityHaPerHour} ha/h{hrs}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Giấy đăng ký gia hạn đang chờ duyệt hoặc bị từ chối (Bước 11.3) */}
      {drone.pendingRegistration ? (
        <View
          style={
            drone.pendingRegistration.state === 'DOC_REJECTED'
              ? styles.rejectBox
              : styles.expiryBox
          }
        >
          <Ionicons
            name={
              drone.pendingRegistration.state === 'DOC_REJECTED'
                ? 'alert-circle'
                : 'time-outline'
            }
            size={17}
            color={
              drone.pendingRegistration.state === 'DOC_REJECTED'
                ? UI.color.danger
                : UI.color.warning
            }
          />
          <Text
            style={
              drone.pendingRegistration.state === 'DOC_REJECTED'
                ? styles.rejectBoxReason
                : styles.expiryBoxText
            }
          >
            {drone.pendingRegistration.state === 'DOC_REJECTED'
              ? `Giấy đăng ký gia hạn bị từ chối: ${drone.pendingRegistration.reviewNote || 'Vui lòng nộp lại.'}`
              : `Đang chờ duyệt giấy đăng ký mới (${drone.pendingRegistration.registrationNo || '—'}, hạn ${drone.pendingRegistration.registrationExpiryDate || '—'}).`}
          </Text>
        </View>
      ) : null}

      {/* Lý do bị từ chối (Story #14) */}
      {isRejected ? (
        <View style={styles.rejectBox}>
          <Ionicons name="alert-circle" size={18} color={UI.color.danger} />
          <View style={styles.flex}>
            <Text style={styles.rejectBoxTitle}>Hồ sơ cần chỉnh sửa & gửi lại</Text>
            <Text style={styles.rejectBoxReason}>
              Lý do: {drone.reviewNote || 'Giấy tờ đăng ký hoặc thông số chưa hợp lệ.'}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Cảnh báo sắp hết hạn */}
      {drone.expired || drone.expiringSoon ? (
        <View style={styles.expiryBox}>
          <Ionicons name="warning-outline" size={17} color={UI.color.warning} />
          <Text style={styles.expiryBoxText}>
            {drone.expired
              ? 'Giấy chứng nhận đăng ký đã hết hạn. Vui lòng cập nhật giấy mới.'
              : `Giấy đăng ký sẽ hết hạn sau ${drone.daysUntilExpiry} ngày.`}
          </Text>
        </View>
      ) : null}

      <Pressable
        onPress={onEdit}
        style={({ pressed }) => [
          isRejected || isExpiredLicense ? styles.resubmitBtn : styles.editOutlineBtn,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons
          name={
            isExpiredLicense
              ? 'document-attach-outline'
              : isRejected
                ? 'refresh-outline'
                : 'create-outline'
          }
          size={17}
          color={isRejected || isExpiredLicense ? '#FFFFFF' : AgriColors.primary}
        />
        <Text style={isRejected || isExpiredLicense ? styles.resubmitBtnText : styles.editOutlineBtnText}>
          {isExpiredLicense
            ? 'Nộp giấy đăng ký mới'
            : isRejected
              ? 'Chỉnh sửa & Gửi duyệt lại'
              : 'Xem / Chỉnh sửa hồ sơ máy'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  addHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBarWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  filterRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  filterPillActive: {
    backgroundColor: '#0F766E',
    borderColor: '#2DD4BF',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  centerSub: {
    fontSize: 14,
    color: UI.color.textMuted,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 36,
  },
  container: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    gap: 12,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    color: UI.color.textSubtle,
    textAlign: 'center',
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 12,
  },
  cardRejected: {
    borderColor: '#FCA5A5',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbBox: {
    width: 64,
    height: 64,
    borderRadius: 14,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  cardHeaderInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  droneTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  badgePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaLine: {
    fontSize: 12,
    color: UI.color.textMuted,
  },
  metaStrong: {
    fontWeight: '600',
    color: '#111827',
  },
  specsGrid: {
    flexDirection: 'row',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    paddingVertical: 9,
    paddingHorizontal: 6,
  },
  specCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  specValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  specLabel: {
    fontSize: 11,
    color: UI.color.textSubtle,
  },
  cropChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cropChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  cropChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rejectBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  rejectBoxTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#991B1B',
  },
  rejectBoxReason: {
    fontSize: 12,
    color: '#7F1D1D',
    lineHeight: 17,
    marginTop: 2,
  },
  expiryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  expiryBoxText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
  },
  editOutlineBtn: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 11,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  editOutlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  resubmitBtn: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 11,
    backgroundColor: AgriColors.primary,
  },
  resubmitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.82,
  },
});
