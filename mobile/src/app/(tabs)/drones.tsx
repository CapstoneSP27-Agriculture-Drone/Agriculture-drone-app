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
  extractApiErrorMessage,
  fetchDroneEligibility,
  fetchMyPartnerProfile,
  type DroneResponse,
} from '../../api/partner';
import {
  DashboardNavigationCard,
  DEFAULT_DRONE_STATISTICS,
  DroneImageContainer,
  DroneInfoHeader,
  DroneStatistics,
  type DashboardIconName,
  type DroneStatisticEntry,
} from '../../components/dashboard';
import { AgriColors } from '../../constants/theme';
import { useAuthSession } from '../../features/auth/useAuthSession';
import { confirm, toast } from '../../ui/feedback';
import { UI } from '../../ui/tokens';

function droneStateVietnamese(drone: DroneResponse): string {
  if (drone.inactiveReason === 'REGISTRATION_EXPIRED' || (drone.stateLabel === 'INACTIVE' && drone.expired)) {
    return 'Hết giấy phép — cần nộp giấy đăng ký mới';
  }
  switch (drone.stateLabel) {
    case 'APPROVED':
      return 'Thiết bị đã được phê duyệt';
    case 'DOC_REJECTED':
      return `Bị từ chối: ${drone.reviewNote || 'Cần chỉnh sửa giấy tờ'}`;
    case 'INACTIVE':
      return 'Ngừng hoạt động';
    default:
      return 'Đang chờ phê duyệt';
  }
}

export default function DronesTab() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const horizontalPadding = width <= 375 ? 16 : width < 410 ? 18 : 20;
  const { isAuthenticated } = useAuthSession();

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

  const statistics: readonly [DroneStatisticEntry, DroneStatisticEntry, DroneStatisticEntry] =
    selectedDrone
      ? [
          {
            id: 'productivity',
            value:
              selectedDrone.productivityHaPerHour != null
                ? String(selectedDrone.productivityHaPerHour)
                : '--',
            unit: 'ha/giờ',
            label: 'Năng suất phun',
          },
          {
            id: 'tank-capacity',
            value:
              selectedDrone.tankCapacityL != null ? String(selectedDrone.tankCapacityL) : '--',
            unit: 'L',
            label: 'Dung tích bình',
          },
          {
            id: 'takeoff-weight',
            value:
              selectedDrone.maxTakeoffWeightKg != null
                ? String(selectedDrone.maxTakeoffWeightKg)
                : '--',
            unit: 'kg',
            label: 'KL cất cánh',
          },
        ]
      : DEFAULT_DRONE_STATISTICS;

  const openDroneList = () => router.push('/partner/drone-list' as never);

  // Bước 1 -> 1.1 -> 1.2 [CHỐT 30/12]: Kiểm tra điều kiện KYC & Hồ sơ bay trước khi mở form thêm drone
  const openAddDrone = async () => {
    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }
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
            'Bạn cần hoàn tất và được duyệt KYC (CCCD & ảnh chân dung) trước khi thêm máy bay.',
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

  const openEditSelectedDrone = () => {
    if (selectedDrone) {
      router.push(`/partner/drone-form?id=${selectedDrone.id}` as never);
    } else {
      void openAddDrone();
    }
  };

  const navigationCards: ReadonlyArray<{
    id: string;
    iconName: DashboardIconName;
    title: string;
    description: string;
    onPress?: () => void;
  }> = [
    ...(selectedDrone
      ? [
          {
            id: 'device-information',
            iconName: 'hardware-chip-outline' as DashboardIconName,
            title: 'Điều chỉnh thông số máy bay',
            description: `${selectedDrone.brand} ${selectedDrone.modelName} • Bề rộng phun ${selectedDrone.swathWidthM ?? '--'} m, năng suất ${selectedDrone.productivityHaPerHour ?? '--'} ha/giờ`,
            onPress: openEditSelectedDrone,
          },
        ]
      : []),
    {
      id: 'partner-drone-list',
      iconName: 'list-outline',
      title: `Danh sách đội máy bay (${drones.length})`,
      description: 'Xem trạng thái duyệt, lý do từ chối và quản lý tất cả máy bay',
      onPress: openDroneList,
    },
    {
      id: 'flight-history',
      iconName: 'time-outline',
      title: 'Lịch sử chuyến bay',
      description: 'Nhật ký nhiệm vụ phun và hồ sơ đường bay đã thực hiện',
    },
    {
      id: 'battery-information',
      iconName: 'battery-charging-outline',
      title: 'Thông tin pin',
      description: 'Tình trạng sức khỏe pin và số chu kỳ sạc xả',
    },
    {
      id: 'maintenance',
      iconName: 'construct-outline',
      title: 'Bảo dưỡng định kỳ',
      description: 'Danh mục kiểm tra kỹ thuật và nhật ký bảo trì thiết bị',
    },
  ];

  const selectedDroneExpiryWarning = selectedDrone?.expired
    ? `Giấy đăng ký máy bay ${selectedDrone.modelName} đã hết hạn ngày ${selectedDrone.registrationExpiryDate}.`
    : selectedDrone?.expiringSoon
      ? `Giấy đăng ký máy bay ${selectedDrone.modelName} sắp hết hạn (còn ${selectedDrone.daysUntilExpiry} ngày).`
      : null;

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
          {/* Thanh thao tác nhanh chỉ dành cho quản lý Máy bay */}
          <View style={styles.fleetActionBar}>
            <View style={styles.fleetTitleWrap}>
              <Text style={styles.fleetTitle}>Đội máy bay của tôi</Text>
              <Text style={styles.fleetSubtitle}>
                {drones.length > 0
                  ? `${drones.length} thiết bị đã khai báo`
                  : 'Chưa có máy bay nào được thêm'}
              </Text>
            </View>

            <Pressable
              onPress={openAddDrone}
              accessibilityRole="button"
              accessibilityLabel="Thêm máy bay mới"
              style={({ pressed }) => [styles.addDroneBtn, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={17} color="#FFFFFF" />
              <Text style={styles.addDroneBtnText}>Thêm máy bay</Text>
            </Pressable>
          </View>

          {/* Thanh chuyển đổi nhanh khi có nhiều máy bay */}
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

          {/* Cảnh báo riêng của chiếc máy bay đang chọn */}
          {selectedDrone?.stateLabel === 'DOC_REJECTED' ? (
            <Pressable onPress={openEditSelectedDrone} style={styles.rejectAlert}>
              <Ionicons name="alert-circle" size={18} color={UI.color.danger} />
              <Text style={styles.rejectAlertText} numberOfLines={2}>
                Từ chối máy bay: {selectedDrone.reviewNote || 'Giấy tờ chưa hợp lệ'} (Chạm để sửa & gửi lại)
              </Text>
            </Pressable>
          ) : null}

          {selectedDroneExpiryWarning ? (
            <View style={styles.expiryAlert}>
              <Ionicons name="warning-outline" size={18} color={UI.color.warning} />
              <Text style={styles.expiryAlertText}>{selectedDroneExpiryWarning}</Text>
            </View>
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
              droneId={selectedDrone ? `Sê-ri: ${selectedDrone.serialNumber}` : undefined}
              connectionStatus={
                selectedDrone
                  ? selectedDrone.stateLabel === 'APPROVED'
                    ? 'active'
                    : 'offline'
                  : 'offline'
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

          {/* Section E: Additional drone cards */}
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
    paddingTop: 14,
    paddingBottom: 28,
  },
  container: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
  },
  fleetActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  fleetTitleWrap: {
    flex: 1,
    gap: 2,
  },
  fleetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  fleetSubtitle: {
    fontSize: 12,
    color: '#64748B',
  },
  addDroneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
  },
  addDroneBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  rejectAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    marginBottom: 10,
  },
  rejectAlertText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: UI.color.danger,
  },
  expiryAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 10,
  },
  expiryAlertText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: UI.color.warning,
  },
  droneTabsRow: {
    gap: 8,
    paddingBottom: 10,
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
    backgroundColor: AgriColors.primary,
    borderColor: AgriColors.primary,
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
    marginBottom: 14,
  },
  navigationList: {
    gap: 10,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.8,
  },
});
