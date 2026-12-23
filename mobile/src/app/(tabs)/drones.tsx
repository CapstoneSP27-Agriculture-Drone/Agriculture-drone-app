import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  fetchMyPartnerProfile,
  type DroneResponse,
  type PartnerStateLabel,
} from '../../api/partner';
import { fetchMyUser } from '../../api/user';
import { useAuthSession } from '../../features/auth/useAuthSession';
import {
  DashboardHeader,
  DashboardNavigationCard,
  DEFAULT_DRONE_STATISTICS,
  DroneImageContainer,
  DroneInfoHeader,
  DroneStatistics,
  type DashboardIconName,
  type DroneStatisticEntry,
} from '../../components/dashboard';
import { AgriColors } from '../../constants/theme';
import { UI } from '../../ui/tokens';

function partnerBadgeMeta(state?: PartnerStateLabel): {
  label: string;
  bg: string;
  border: string;
  text: string;
} {
  switch (state) {
    case 'ACTIVE':
      return { label: 'Đối tác ACTIVE', bg: '#ECFDF5', border: '#A7F3D0', text: '#15803D' };
    case 'SUBMITTED':
      return { label: 'Hồ sơ chờ duyệt', bg: '#FEF3C7', border: '#FDE68A', text: '#B45309' };
    case 'DOC_REJECTED':
      return { label: 'Hồ sơ bị từ chối', bg: '#FEE2E2', border: '#FCA5A5', text: '#B91C1C' };
    case 'SUSPENDED':
      return { label: 'Đối tác tạm khóa', bg: '#FEE2E2', border: '#FCA5A5', text: '#B91C1C' };
    default:
      return { label: 'Chưa đăng ký đối tác', bg: '#F3F4F6', border: '#E5E7EB', text: '#4B5563' };
  }
}

function droneStateVietnamese(drone: DroneResponse): string {
  switch (drone.stateLabel) {
    case 'APPROVED':
      return 'Drone đã duyệt (APPROVED)';
    case 'DOC_REJECTED':
      return `Bị từ chối: ${drone.reviewNote || 'Cần sửa giấy tờ'}`;
    case 'INACTIVE':
      return 'Ngừng hoạt động (INACTIVE)';
    default:
      return 'Đang chờ duyệt (SUBMITTED)';
  }
}

export default function DronesTab() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const horizontalPadding = width <= 375 ? 16 : width < 410 ? 18 : 20;
  const { isAuthenticated } = useAuthSession();

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    enabled: isAuthenticated,
    retry: false,
  });

  const profileQuery = useQuery({
    queryKey: ['partner-me'],
    queryFn: fetchMyPartnerProfile,
    enabled: isAuthenticated,
    retry: false,
  });

  const partner = profileQuery.data;
  const drones = partner?.drones ?? [];
  const [selectedDroneId, setSelectedDroneId] = useState<string | null>(null);

  useEffect(() => {
    if (drones.length === 0) {
      setSelectedDroneId(null);
      return;
    }
    if (!selectedDroneId || !drones.some((d) => d.id === selectedDroneId)) {
      setSelectedDroneId(drones[0].id);
    }
  }, [drones, selectedDroneId]);

  const selectedDrone = drones.find((d) => d.id === selectedDroneId) ?? null;
  const badge = partnerBadgeMeta(partner?.stateLabel);

  const statistics: readonly [DroneStatisticEntry, DroneStatisticEntry, DroneStatisticEntry] =
    selectedDrone
      ? [
          {
            id: 'productivity',
            value:
              selectedDrone.productivityHaPerHour != null
                ? String(selectedDrone.productivityHaPerHour)
                : '--',
            unit: 'ha/h',
            label: 'Productivity',
          },
          {
            id: 'tank-capacity',
            value:
              selectedDrone.tankCapacityL != null ? String(selectedDrone.tankCapacityL) : '--',
            unit: 'L',
            label: 'Tank Capacity',
          },
          {
            id: 'takeoff-weight',
            value:
              selectedDrone.maxTakeoffWeightKg != null
                ? String(selectedDrone.maxTakeoffWeightKg)
                : '--',
            unit: 'kg',
            label: 'Takeoff Weight',
          },
        ]
      : DEFAULT_DRONE_STATISTICS;

  const openFlightProfile = () => router.push('/partner/flight-profile' as never);
  const openAddDrone = () => {
    if (partner && !partner.registered) {
      openFlightProfile();
      return;
    }
    router.push('/partner/drone-form' as never);
  };
  const openEditSelectedDrone = () => {
    if (selectedDrone) {
      router.push(`/partner/drone-form?id=${selectedDrone.id}` as never);
    } else {
      openAddDrone();
    }
  };

  const navigationCards: ReadonlyArray<{
    id: string;
    iconName: DashboardIconName;
    title: string;
    description: string;
    onPress?: () => void;
  }> = [
    {
      id: 'flight-profile',
      iconName: 'shield-checkmark-outline',
      title: partner?.registered ? 'Hồ sơ bay & Khu vực phục vụ' : 'Trở thành đối tác bay',
      description: partner?.registered
        ? `${badge.label}${partner.eligibleForOrders ? ' • Đủ điều kiện nhận đơn' : ''}`
        : 'Khai báo giấy phép điều khiển & khu vực phục vụ để nhận đơn',
      onPress: openFlightProfile,
    },
    {
      id: 'device-information',
      iconName: 'hardware-chip-outline',
      title: 'Device Information',
      description: selectedDrone
        ? `${selectedDrone.brand} ${selectedDrone.modelName} • Bấm để xem / chỉnh sửa hồ sơ máy`
        : 'Hardware specifications and registration certificate',
      onPress: openEditSelectedDrone,
    },
    {
      id: 'flight-history',
      iconName: 'time-outline',
      title: 'Flight History',
      description: 'Past missions and flight records placeholder',
    },
    {
      id: 'battery-information',
      iconName: 'battery-charging-outline',
      title: 'Battery Information',
      description: 'Battery health and cycle status placeholder',
    },
    {
      id: 'maintenance',
      iconName: 'construct-outline',
      title: 'Maintenance',
      description: 'Inspection checklist and service logs placeholder',
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={profileQuery.isRefetching}
            onRefresh={() => void profileQuery.refetch()}
            tintColor={AgriColors.primary}
          />
        }
      >
        <View style={styles.container}>
          {/* Section A: Header */}
          <DashboardHeader
            hasUnreadNotifications={Boolean(partner?.expiryWarnings?.length)}
            onMenuPress={openFlightProfile}
          />

          {/* Partner Onboarding / Status Bar (Luồng 1) */}
          {!isAuthenticated ? (
            <Pressable
              onPress={() => router.push('/(auth)/login')}
              style={styles.kycStepBanner}
            >
              <Ionicons name="log-in-outline" size={18} color="#0369A1" />
              <Text style={styles.kycStepText}>
                Đăng nhập OTP & xác thực KYC để bắt đầu đăng ký đối tác và drone
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#0369A1" />
            </Pressable>
          ) : meQuery.data && meQuery.data.kycStatus !== 'APPROVED' ? (
            <Pressable
              onPress={() => router.push('/kyc' as never)}
              style={styles.kycStepBanner}
            >
              <Ionicons name="id-card-outline" size={18} color="#0369A1" />
              <Text style={styles.kycStepText}>
                {meQuery.data.kycStatus === 'PENDING'
                  ? 'KYC đang chờ duyệt — hoàn tất duyệt KYC để nộp hồ sơ đối tác'
                  : 'Tiền điều kiện: Bấm xác thực KYC (CCCD 2 mặt & ảnh chân dung)'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#0369A1" />
            </Pressable>
          ) : null}

          <View style={styles.partnerBar}>
            <View style={[styles.partnerBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
              <Text style={[styles.partnerBadgeText, { color: badge.text }]}>{badge.label}</Text>
            </View>

            <View style={styles.partnerActions}>
              {!partner?.registered || partner.stateLabel === 'DOC_REJECTED' ? (
                <Pressable onPress={openFlightProfile} style={styles.primaryMiniBtn}>
                  <Text style={styles.primaryMiniBtnText}>
                    {partner?.stateLabel === 'DOC_REJECTED' ? 'Sửa hồ sơ' : 'Trở thành đối tác'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable onPress={openAddDrone} style={styles.outlineMiniBtn}>
                <Ionicons name="add" size={16} color={AgriColors.primary} />
                <Text style={styles.outlineMiniBtnText}>Thêm drone</Text>
              </Pressable>
            </View>
          </View>

          {partner?.stateLabel === 'DOC_REJECTED' && partner.verificationNote ? (
            <Pressable onPress={openFlightProfile} style={styles.rejectAlert}>
              <Ionicons name="alert-circle" size={18} color={UI.color.danger} />
              <Text style={styles.rejectAlertText} numberOfLines={2}>
                Từ chối hồ sơ bay: {partner.verificationNote} (Chạm để sửa & gửi lại)
              </Text>
            </Pressable>
          ) : null}

          {partner?.expiryWarnings && partner.expiryWarnings.length > 0 ? (
            <View style={styles.expiryAlert}>
              <Ionicons name="warning-outline" size={18} color={UI.color.warning} />
              <Text style={styles.expiryAlertText}>{partner.expiryWarnings[0]}</Text>
            </View>
          ) : null}

          {/* Drone Switcher Pills when partner has multiple drones */}
          {drones.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.droneTabsRow}
            >
              {drones.map((d) => {
                const active = d.id === selectedDrone?.id;
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => setSelectedDroneId(d.id)}
                    style={[styles.dronePill, active && styles.dronePillActive]}
                  >
                    <Text
                      style={[styles.dronePillText, active && styles.dronePillTextActive]}
                      numberOfLines={1}
                    >
                      {d.modelName} • {d.serialNumber}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {/* Section B: Drone information header */}
          <View style={styles.section}>
            <DroneInfoHeader
              droneName={selectedDrone ? `${selectedDrone.brand} ${selectedDrone.modelName}` : undefined}
              droneModel={
                selectedDrone?.registrationNo
                  ? `ĐK: ${selectedDrone.registrationNo}`
                  : undefined
              }
              droneId={selectedDrone ? `SN: ${selectedDrone.serialNumber}` : undefined}
              connectionStatus={
                selectedDrone
                  ? selectedDrone.stateLabel === 'APPROVED'
                    ? 'active'
                    : 'offline'
                  : 'active'
              }
              deviceStatus={selectedDrone ? droneStateVietnamese(selectedDrone) : undefined}
            />
          </View>

          {/* Section C: Main drone image container */}
          <View style={styles.section}>
            <DroneImageContainer
              imageSource={selectedDrone?.imageUrl ? { uri: selectedDrone.imageUrl } : undefined}
            />
          </View>

          {/* Section D: Drone statistics */}
          <View style={styles.section}>
            <DroneStatistics items={statistics} />
          </View>

          {/* Section E: Additional information cards */}
          <View style={styles.navigationList}>
            {navigationCards.map((card) => (
              <DashboardNavigationCard
                key={card.id}
                iconName={card.iconName}
                title={card.title}
                description={card.description}
                onPress={card.onPress}
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 28,
  },
  container: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
  },
  partnerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  kycStepBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    marginBottom: 10,
  },
  kycStepText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#0C4A6E',
    lineHeight: 17,
  },
  partnerBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  partnerBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  partnerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryMiniBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: AgriColors.primary,
  },
  primaryMiniBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  outlineMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: AgriColors.primary,
  },
  outlineMiniBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  rejectAlert: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: UI.color.dangerSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  rejectAlertText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#7F1D1D',
  },
  expiryAlert: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: UI.color.warningSoft,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  expiryAlertText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
  },
  droneTabsRow: {
    paddingTop: 10,
    gap: 8,
  },
  dronePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  dronePillActive: {
    backgroundColor: '#111827',
    borderColor: '#111827',
  },
  dronePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  dronePillTextActive: {
    color: '#FFFFFF',
  },
  section: {
    marginTop: 12,
  },
  navigationList: {
    marginTop: 18,
    gap: 10,
  },
});
