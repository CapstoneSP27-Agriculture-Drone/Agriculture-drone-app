import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';

import { fetchMyUser, type KycStatus, type UserRole } from '../../api/user';
import { AgriColors } from '../../constants/theme';
import { useAuth } from '../../features/auth/AuthProvider';
import { formatPhoneForDisplay } from '../../features/profile/schema';
import { UI } from '../../ui/tokens';

function roleLabelVietnamese(role?: UserRole): string {
  switch (role) {
    case 'PARTNER':
      return 'Đối tác bay';
    case 'PILOT':
      return 'Phi công';
    case 'ADMIN':
      return 'Quản trị viên';
    default:
      return 'Nông dân';
  }
}

function kycBadge(status?: KycStatus) {
  switch (status) {
    case 'APPROVED':
      return {
        label: 'Xác thực danh tính: Đã duyệt',
        bg: '#F0FDFA',
        border: '#2DD4BF',
        text: '#0F766E',
      };
    case 'PENDING':
      return {
        label: 'Xác thực danh tính: Chờ duyệt',
        bg: '#FEF3C7',
        border: '#FDE68A',
        text: '#B45309',
      };
    case 'REJECTED':
      return {
        label: 'Xác thực danh tính: Từ chối (Cần gửi lại)',
        bg: '#FEE2E2',
        border: '#FCA5A5',
        text: '#B91C1C',
      };
    default:
      return {
        label: 'Xác thực danh tính: Chưa xác thực',
        bg: '#F0FDFA',
        border: '#CCFBF1',
        text: '#0F766E',
      };
  }
}

function getInitials(name?: string | null, fallback?: string | null): string {
  const src = (name || fallback || 'ND').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function InfoRow({
  icon,
  label,
  value,
  placeholder,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string | null;
  placeholder: string;
}) {
  const hasValue = Boolean(value && value.trim().length > 0);
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIconBox}>
        <Ionicons name={icon} size={18} color={AgriColors.primary} />
      </View>
      <View style={styles.infoTextWrap}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={[styles.infoValue, !hasValue && styles.infoPlaceholder]}>
          {hasValue ? value : placeholder}
        </Text>
      </View>
    </View>
  );
}

export default function ProfileTab() {
  const router = useRouter();
  const { session, user, signOut } = useAuth();
  const isAuthenticated = Boolean(session?.access_token);
  const [signingOut, setSigningOut] = useState(false);

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    enabled: isAuthenticated,
    retry: false,
  });

  const me = meQuery.data;
  const kyc = kycBadge(me?.kycStatus);
  const displayPhone = formatPhoneForDisplay(me?.phone || user?.phone);
  const displayEmail = me?.email || user?.email || '';

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      Toast.show({
        type: 'info',
        text1: 'Đã đăng xuất',
        text2: 'Hẹn gặp lại bạn trên ứng dụng.',
      });
    } finally {
      setSigningOut(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <Card style={styles.card}>
          <Card.Title title="Tài khoản người dùng" subtitle="Hồ sơ Nông dân / Đối tác bay" />
          <Card.Content style={styles.content}>
            <Text variant="bodyMedium">
              Đăng nhập tài khoản để xem và cập nhật thông tin cá nhân, xác thực căn cước hoặc đăng ký đối tác vận hành máy bay.
            </Text>
            <Button
              mode="contained"
              buttonColor={AgriColors.primary}
              onPress={() => router.push('/(auth)/login')}
            >
              Mở màn hình Đăng nhập
            </Button>
          </Card.Content>
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={meQuery.isRefetching}
          onRefresh={() => void meQuery.refetch()}
          tintColor={AgriColors.primary}
          colors={[AgriColors.primary]}
        />
      }
    >
      <View style={styles.innerWrap}>
        {/* Thẻ 1: Nhận diện người dùng */}
        <View style={styles.heroCard}>
          <View style={styles.heroRow}>
            <View style={styles.avatarCircle}>
              {me?.avatarUrl ? (
                <Image source={{ uri: me.avatarUrl }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarInitials}>
                  {getInitials(me?.fullName, displayEmail || displayPhone)}
                </Text>
              )}
            </View>

            <View style={styles.heroInfo}>
              <Text style={styles.heroName} numberOfLines={1}>
                {me?.fullName || 'Chưa cập nhật họ tên'}
              </Text>
              <View style={styles.rolePill}>
                <View style={styles.roleDot} />
                <Text style={styles.rolePillText}>{roleLabelVietnamese(me?.role)}</Text>
              </View>
            </View>

            <Pressable
              onPress={() => router.push('/profile-edit' as never)}
              style={({ pressed }) => [styles.editChipBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Chỉnh sửa hồ sơ cá nhân"
            >
              <Ionicons name="create-outline" size={16} color={AgriColors.primary} />
              <Text style={styles.editChipText}>Sửa</Text>
            </Pressable>
          </View>
        </View>

        {/* Thẻ 2: Thông tin hồ sơ cá nhân & Liên hệ */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Thông tin hồ sơ cá nhân</Text>
            <Pressable
              onPress={() => router.push('/profile-edit' as never)}
              hitSlop={8}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={styles.sectionActionLink}>Cập nhật</Text>
            </Pressable>
          </View>

          <View style={styles.infoList}>
            <InfoRow
              icon="person-outline"
              label="Họ và tên"
              value={me?.fullName}
              placeholder="Chưa cập nhật họ và tên"
            />
            <View style={styles.divider} />
            <InfoRow
              icon="call-outline"
              label="Số điện thoại liên hệ"
              value={displayPhone}
              placeholder="Chưa cập nhật số điện thoại"
            />
            <View style={styles.divider} />
            <InfoRow
              icon="mail-outline"
              label="Địa chỉ Email"
              value={displayEmail}
              placeholder="Chưa cập nhật địa chỉ email"
            />
            <View style={styles.divider} />
            <InfoRow
              icon="location-outline"
              label="Tỉnh / Thành phố"
              value={me?.province}
              placeholder="Chưa cập nhật tỉnh / thành phố"
            />
            <View style={styles.divider} />
            <InfoRow
              icon="home-outline"
              label="Địa chỉ liên hệ"
              value={me?.addressText}
              placeholder="Chưa cập nhật địa chỉ chi tiết"
            />
          </View>

          <Button
            mode="contained"
            buttonColor={AgriColors.primary}
            textColor="#FFFFFF"
            icon="account-edit-outline"
            onPress={() => router.push('/profile-edit' as never)}
          >
            Chỉnh sửa thông tin cá nhân
          </Button>
        </View>

        {/* Thẻ 3: Xác thực pháp lý & Đối tác */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Pháp lý & Đăng ký dịch vụ</Text>

          <Pressable
            onPress={() => router.push('/kyc' as never)}
            style={[styles.kycRow, { backgroundColor: kyc.bg, borderColor: kyc.border }]}
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={kyc.text} />
            <View style={styles.flexOne}>
              <Text style={[styles.kycLabel, { color: kyc.text }]}>{kyc.label}</Text>
              {me?.kycStatus === 'REJECTED' && me.kycNote ? (
                <Text style={styles.kycSub}>Lý do: {me.kycNote}</Text>
              ) : (
                <Text style={styles.kycSub}>Căn cước công dân 2 mặt & ảnh chân dung</Text>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={kyc.text} />
          </Pressable>

          <Button
            mode="outlined"
            textColor={AgriColors.primary}
            style={styles.partnerBtn}
            onPress={() => router.push('/kyc' as never)}
          >
            Xác thực danh tính (CCCD)
          </Button>

          <Button
            mode="outlined"
            textColor={AgriColors.primary}
            style={styles.partnerBtn}
            onPress={() => router.push('/partner/flight-profile' as never)}
          >
            Trở thành đối tác / Hồ sơ bay
          </Button>

          <Button
            mode="contained"
            buttonColor={AgriColors.danger}
            textColor="#FFFFFF"
            loading={signingOut}
            disabled={signingOut}
            onPress={() => {
              void handleSignOut();
            }}
          >
            Đăng xuất
          </Button>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: AgriColors.background },
  scrollContent: { padding: 16, paddingBottom: 32 },
  innerWrap: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    gap: 14,
  },
  card: {
    backgroundColor: AgriColors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  content: { gap: 12 },
  heroCard: {
    backgroundColor: AgriColors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    padding: 16,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F0FDFA',
    borderWidth: 2,
    borderColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F766E',
  },
  heroInfo: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  heroName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  roleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2DD4BF',
  },
  rolePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  editChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  editChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  sectionCard: {
    backgroundColor: AgriColors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  sectionActionLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  infoList: {
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  infoIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  infoTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: UI.color.textSubtle,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
    lineHeight: 20,
  },
  infoPlaceholder: {
    fontWeight: '400',
    color: '#9CA3AF',
    fontStyle: 'italic',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
  },
  flexOne: {
    flex: 1,
  },
  kycRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  kycLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  kycSub: {
    fontSize: 12,
    color: '#4B5563',
  },
  partnerBtn: {
    borderColor: AgriColors.primary,
  },
  pressed: {
    opacity: 0.75,
  },
});
