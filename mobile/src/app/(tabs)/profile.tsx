import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Menu, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchMyNotifications } from '../../api/notifications';
import { fetchMyPartnerProfile } from '../../api/partner';
import { fetchMyUser } from '../../api/user';
import { fetchMyWalletApi } from '../../api/wallet';
import { formatVND } from '../../domain/money';
import { AgriColors } from '../../constants/theme';
import { FontFamilies } from '../../constants/typography';
import { useAuth } from '../../features/auth/AuthProvider';
import { EditNameModal } from '../../features/profile/components/EditNameModal';
import {
  resolveDisplayName,
  resolveKycBadge,
  resolvePartnerBadge,
  resolveRoleLabel,
  type StatusBadgeStyle,
} from '../../features/profile/profileHelpers';
import { formatPhoneForDisplay } from '../../features/profile/schema';
import { confirm, toast } from '../../ui/feedback';

const SUPPORT_EMAIL = 'support@agridrone.vn';
const SCREEN_BG = '#F6F7F9';

interface UtilityRowItem {
  key: string;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  hasRedDot?: boolean;
  rightText?: string;
  onPress: () => void;
}

function StatusPill({ badge }: { badge: StatusBadgeStyle }) {
  return (
    <View style={[styles.badgePill, { backgroundColor: badge.bg }]}>
      <View style={[styles.badgeDot, { backgroundColor: badge.dotColor }]} />
      <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
    </View>
  );
}

export default function ProfileTab() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, user, signOut } = useAuth();
  const isAuthenticated = Boolean(session?.access_token);

  const [signingOut, setSigningOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [settingsMenuVisible, setSettingsMenuVisible] = useState(false);
  const [editNameVisible, setEditNameVisible] = useState(false);

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    enabled: isAuthenticated,
    retry: false,
  });

  const partnerQuery = useQuery({
    queryKey: ['partner-me'],
    queryFn: fetchMyPartnerProfile,
    enabled: isAuthenticated,
    retry: false,
  });

  const notificationsQuery = useQuery({
    queryKey: ['my-notifications'],
    queryFn: fetchMyNotifications,
    enabled: isAuthenticated,
    retry: false,
  });

  const walletQuery = useQuery({
    queryKey: ['my-wallet'],
    queryFn: fetchMyWalletApi,
    enabled: isAuthenticated,
    retry: false,
  });

  const unreadNotifCount = notificationsQuery.data?.unreadCount ?? 0;
  const walletBalance = walletQuery.data?.availableBalance ?? 0;

  const me = meQuery.data;
  const partner = partnerQuery.data;

  const displayName = resolveDisplayName(me, user);
  const roleLabel = resolveRoleLabel(me?.role);
  const kycBadge = resolveKycBadge(me?.kycStatus);
  const partnerBadge = resolvePartnerBadge(partner?.stateLabel);
  const displayPhone = formatPhoneForDisplay(me?.phone || user?.phone);
  const displayEmail = me?.email || user?.email || '';
  const contactSummary = [displayPhone, displayEmail, me?.province].filter(Boolean).join(' • ');

  const showComingSoon = useCallback((featureName?: string) => {
    toast.info(
      'Tính năng đang phát triển',
      featureName ? `${featureName} sẽ sớm ra mắt.` : 'Sẽ sớm ra mắt trong phiên bản tới.',
    );
  }, []);

  const handleRefresh = useCallback(async () => {
    if (!isAuthenticated) return;
    setRefreshing(true);
    try {
      await Promise.all([meQuery.refetch(), partnerQuery.refetch()]);
    } finally {
      setRefreshing(false);
    }
  }, [isAuthenticated, meQuery, partnerQuery]);

  const handleSignOut = useCallback(async () => {
    setSettingsMenuVisible(false);
    const ok = await confirm({
      variant: 'danger',
      icon: 'log-out-outline',
      title: 'Đăng xuất tài khoản?',
      message: 'Bạn sẽ cần đăng nhập lại để tiếp tục sử dụng ứng dụng.',
      cancelText: 'Hủy',
      confirmText: 'Đăng xuất',
    });
    if (!ok) return;

    setSigningOut(true);
    try {
      await signOut();
      toast.info('Đã đăng xuất', 'Hẹn gặp lại bạn trên AgriDrone.');
    } finally {
      setSigningOut(false);
    }
  }, [signOut]);

  const handleOpenSupportEmail = useCallback(async () => {
    const mailUrl = `mailto:${SUPPORT_EMAIL}`;
    try {
      const canOpen = await Linking.canOpenURL(mailUrl);
      if (canOpen) {
        await Linking.openURL(mailUrl);
      } else {
        toast.info('Email hỗ trợ', `Gửi email tới ${SUPPORT_EMAIL}`);
      }
    } catch {
      toast.error('Không thể mở ứng dụng Email', `Liên hệ ${SUPPORT_EMAIL}`);
    }
  }, []);

  const handlePressUserHeader = useCallback(() => {
    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }
    router.push('/profile-edit' as never);
  }, [isAuthenticated, router]);

  const handlePressPartnerEntry = useCallback(() => {
    if (me?.kycStatus !== 'APPROVED') {
      toast.warning(
        'Chưa thể đăng ký đối tác bay',
        'Hãy vui lòng xác minh danh tính trước khi trở thành đối tác nhé!',
      );
      return;
    }
    router.push('/partner/flight-profile' as never);
  }, [me?.kycStatus, router]);

  const utilityItems: UtilityRowItem[] = [
    {
      key: 'wallet',
      title: 'Ví của tôi',
      icon: 'wallet-outline',
      rightText: formatVND(walletBalance),
      onPress: () => router.push('/wallet' as never),
    },
    {
      key: 'notifications',
      title: 'Thông báo của tôi',
      icon: 'notifications-outline',
      hasRedDot: unreadNotifCount > 0,
      rightText: unreadNotifCount > 0 ? `${unreadNotifCount} mới` : undefined,
      onPress: () => router.push('/notifications' as never),
    },
    {
      key: 'team',
      title: 'Nhóm',
      icon: 'people-outline',
      onPress: () => showComingSoon('Nhóm'),
    },
    {
      key: 'repair',
      title: 'Dịch vụ sửa chữa',
      icon: 'construct-outline',
      onPress: () => showComingSoon('Dịch vụ sửa chữa'),
    },
    {
      key: 'service-center',
      title: 'Trung tâm dịch vụ',
      icon: 'headset-outline',
      hasRedDot: true,
      onPress: () => showComingSoon('Trung tâm dịch vụ'),
    },
    {
      key: 'academy',
      title: 'Học viện',
      icon: 'school-outline',
      onPress: () => showComingSoon('Học viện'),
    },
    {
      key: 'feedback',
      title: 'Phản hồi',
      icon: 'chatbox-ellipses-outline',
      onPress: () => showComingSoon('Phản hồi'),
    },
    {
      key: 'faq',
      title: 'Những câu hỏi thường gặp',
      icon: 'help-circle-outline',
      onPress: () => showComingSoon('Câu hỏi thường gặp'),
    },
    {
      key: 'support-email',
      title: 'Email hỗ trợ',
      icon: 'mail-outline',
      rightText: SUPPORT_EMAIL,
      onPress: () => {
        void handleOpenSupportEmail();
      },
    },
  ];

  const headerGradientHeight = insets.top + 230;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Soft pastel mint-to-cream header gradient blending seamlessly into #F6F7F9 */}
      <View
        pointerEvents="none"
        style={[styles.headerGradientWrap, { height: headerGradientHeight }]}
      >
        <LinearGradient
          colors={['#CCFBF1', '#F0FDFA', '#FBF5E8']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.35 }}
          style={styles.headerGradientFill}
        />
        <LinearGradient
          colors={['rgba(246, 247, 249, 0)', 'rgba(246, 247, 249, 0.72)', SCREEN_BG]}
          locations={[0, 0.65, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.headerGradientFill}
        />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 10,
            paddingBottom: insets.bottom + 28,
          },
        ]}
        refreshControl={
          isAuthenticated ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void handleRefresh();
              }}
              tintColor={AgriColors.primary}
              colors={[AgriColors.primary]}
            />
          ) : undefined
        }
      >
        {/* Top-right action toolbar */}
        <View style={styles.topToolbar}>
          <Pressable
            onPress={() => showComingSoon('Quét mã')}
            accessibilityRole="button"
            accessibilityLabel="Quét mã"
            style={({ pressed }) => [
              styles.toolbarCircleBtn,
              pressed ? styles.pressedOpacity : null,
            ]}
          >
            <Ionicons name="scan-outline" size={19} color="#1F2937" />
          </Pressable>

          <Menu
            visible={settingsMenuVisible}
            onDismiss={() => setSettingsMenuVisible(false)}
            contentStyle={styles.settingsMenuContent}
            anchor={
              <Pressable
                onPress={() => setSettingsMenuVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Cài đặt"
                style={({ pressed }) => [
                  styles.toolbarCircleBtn,
                  pressed ? styles.pressedOpacity : null,
                ]}
              >
                <Ionicons name="settings-outline" size={19} color="#1F2937" />
              </Pressable>
            }
          >
            {isAuthenticated ? (
              <>
                <Menu.Item
                  leadingIcon="card-account-details-outline"
                  onPress={() => {
                    setSettingsMenuVisible(false);
                    router.push('/profile-edit' as never);
                  }}
                  title="Cập nhật hồ sơ & liên hệ"
                />
                <Menu.Item
                  leadingIcon="account-edit-outline"
                  onPress={() => {
                    setSettingsMenuVisible(false);
                    setEditNameVisible(true);
                  }}
                  title="Đổi nhanh tên hiển thị"
                />
                <Menu.Item
                  leadingIcon="logout"
                  onPress={() => {
                    void handleSignOut();
                  }}
                  title="Đăng xuất"
                  titleStyle={styles.menuSignOutTitle}
                />
              </>
            ) : (
              <Menu.Item
                leadingIcon="login"
                onPress={() => {
                  setSettingsMenuVisible(false);
                  router.push('/(auth)/login');
                }}
                title="Đăng nhập"
              />
            )}
          </Menu>
        </View>

        {/* User info row: Avatar + Display Name + Edit icon */}
        <Pressable
          onPress={handlePressUserHeader}
          accessibilityRole="button"
          accessibilityLabel={
            isAuthenticated ? 'Xem và chỉnh sửa hồ sơ cá nhân' : 'Đăng nhập tài khoản'
          }
          style={({ pressed }) => [
            styles.userRow,
            pressed ? styles.pressedOpacity : null,
          ]}
        >
          <View style={styles.avatarWrap}>
            {me?.avatarUrl ? (
              <Image source={{ uri: me.avatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Ionicons name="person" size={28} color={AgriColors.primary} />
              </View>
            )}
          </View>

          <View style={styles.userTextCol}>
            <Text style={styles.displayName} numberOfLines={1}>
              {isAuthenticated ? displayName : 'Đăng nhập / Đăng ký'}
            </Text>
            {isAuthenticated ? (
              <Text style={styles.loginHint} numberOfLines={1}>
                {contactSummary || 'Chạm để bổ sung số điện thoại & địa chỉ liên hệ'}
              </Text>
            ) : (
              <Text style={styles.loginHint} numberOfLines={1}>
                Chạm để đăng nhập tài khoản
              </Text>
            )}
          </View>

          <Ionicons
            name={isAuthenticated ? 'create-outline' : 'chevron-forward'}
            size={20}
            color={AgriColors.primary}
          />
        </Pressable>

        {/* Role header & 3-column activity statistics */}
        <View style={styles.statsSection}>
          <Text style={styles.roleTitle}>{roleLabel}</Text>

          <View style={styles.statsRow}>
            <View style={styles.statColumn}>
              <View style={styles.statValueGroup}>
                <Text style={styles.statNumber}>0</Text>
                <Text style={styles.statUnit}>ha</Text>
              </View>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statColumn}>
              <View style={styles.statValueGroup}>
                <Text style={styles.statNumber}>0</Text>
                <Text style={styles.statUnit}>giờ</Text>
              </View>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statColumn}>
              <View style={styles.statValueGroup}>
                <Text style={styles.statNumber}>0</Text>
                <Text style={styles.statUnit}>ngày</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Personal profile, KYC & Partner verification card */}
        {isAuthenticated ? (
          <View style={styles.whiteCard}>
            <Pressable
              onPress={() => router.push('/profile-edit' as never)}
              accessibilityRole="button"
              accessibilityLabel="Thông tin hồ sơ và liên hệ"
              style={({ pressed }) => [
                styles.featureRow,
                pressed ? styles.rowPressedBg : null,
              ]}
            >
              <View style={styles.featureIconCircle}>
                <Ionicons name="person-circle-outline" size={21} color={AgriColors.primary} />
              </View>
              <View style={styles.featureTextCol}>
                <View style={styles.featureTitleRow}>
                  <Text style={styles.featureTitle}>Thông tin hồ sơ & liên hệ</Text>
                </View>
                <Text style={styles.featureSubtitle} numberOfLines={2}>
                  {displayPhone
                    ? `SĐT: ${displayPhone}${me?.addressText ? ` • ${me.addressText}` : me?.province ? ` • ${me.province}` : ''}`
                    : 'Chưa có số điện thoại hoặc địa chỉ liên hệ — chạm để cập nhật'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
            </Pressable>

            <View style={styles.rowDivider} />

            <Pressable
              onPress={() => router.push('/kyc' as never)}
              accessibilityRole="button"
              accessibilityLabel="Xác thực căn cước công dân"
              style={({ pressed }) => [
                styles.featureRow,
                pressed ? styles.rowPressedBg : null,
              ]}
            >
              <View style={styles.featureIconCircle}>
                <Ionicons name="shield-checkmark-outline" size={20} color={AgriColors.primary} />
              </View>
              <View style={styles.featureTextCol}>
                <View style={styles.featureTitleRow}>
                  <Text style={styles.featureTitle}>Xác thực danh tính (CCCD)</Text>
                  <StatusPill badge={kycBadge} />
                </View>
                <Text
                  style={[
                    styles.featureSubtitle,
                    me?.kycStatus === 'REJECTED' ? styles.featureSubtitleError : null,
                  ]}
                  numberOfLines={2}
                >
                  {me?.kycStatus === 'REJECTED' && me.kycNote
                    ? `Lý do: ${me.kycNote}`
                    : 'Căn cước công dân 2 mặt & ảnh chân dung'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
            </Pressable>

            <View style={styles.rowDivider} />

            <Pressable
              onPress={handlePressPartnerEntry}
              accessibilityRole="button"
              accessibilityLabel="Trở thành đối tác bay"
              style={({ pressed }) => [
                styles.featureRow,
                pressed ? styles.rowPressedBg : null,
              ]}
            >
              <View style={styles.featureIconCircle}>
                <Ionicons name="airplane-outline" size={20} color={AgriColors.primary} />
              </View>
              <View style={styles.featureTextCol}>
                <View style={styles.featureTitleRow}>
                  <Text style={styles.featureTitle}>Trở thành đối tác bay</Text>
                  <StatusPill badge={partnerBadge} />
                </View>
                <Text style={styles.featureSubtitle} numberOfLines={2}>
                  {partner?.registered
                    ? 'Quản lý hồ sơ năng lực, giấy phép bay & thiết bị máy bay'
                    : 'Đăng ký hồ sơ bay để nhận đơn dịch vụ phun rải nông nghiệp'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => router.push('/(auth)/login')}
            style={({ pressed }) => [
              styles.loginPromptCard,
              pressed ? styles.pressedOpacity : null,
            ]}
          >
            <View style={styles.featureIconCircle}>
              <Ionicons name="log-in-outline" size={20} color={AgriColors.primary} />
            </View>
            <View style={styles.featureTextCol}>
              <Text style={styles.featureTitle}>Đăng nhập để mở đầy đủ tính năng</Text>
              <Text style={styles.featureSubtitle}>
                Cập nhật hồ sơ, xác thực căn cước và đăng ký trở thành đối tác bay.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
          </Pressable>
        )}

        {/* Utility list card */}
        <View style={styles.whiteCard}>
          {utilityItems.map((item, index) => (
            <View key={item.key}>
              <Pressable
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                style={({ pressed }) => [
                  styles.utilityRow,
                  pressed ? styles.rowPressedBg : null,
                ]}
              >
                <Ionicons name={item.icon} size={20} color="#374151" />
                <View style={styles.utilityTitleWrap}>
                  <Text style={styles.utilityTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {item.hasRedDot ? <View style={styles.redDot} /> : null}
                </View>
                {item.rightText ? (
                  <Text style={styles.utilityRightText} numberOfLines={1}>
                    {item.rightText}
                  </Text>
                ) : null}
                <Ionicons name="chevron-forward" size={17} color="#9CA3AF" />
              </Pressable>
              {index < utilityItems.length - 1 ? <View style={styles.utilityDivider} /> : null}
            </View>
          ))}
        </View>

        {/* Sign Out button card */}
        {isAuthenticated ? (
          <Pressable
            disabled={signingOut}
            onPress={() => {
              void handleSignOut();
            }}
            accessibilityRole="button"
            accessibilityLabel="Đăng xuất"
            style={({ pressed }) => [
              styles.signOutCard,
              pressed ? styles.pressedOpacity : null,
              signingOut ? styles.disabledOpacity : null,
            ]}
          >
            {signingOut ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : (
              <Text style={styles.signOutText}>Đăng xuất</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>

      <EditNameModal
        visible={editNameVisible}
        initialName={me?.fullName?.trim() || displayName}
        me={me}
        onDismiss={() => setEditNameVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  headerGradientWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  headerGradientFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 14,
  },
  topToolbar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  toolbarCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  settingsMenuContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
  },
  menuSignOutTitle: {
    color: '#DC2626',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 6,
  },
  avatarWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#2DD4BF',
    padding: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
  },
  avatarPlaceholder: {
    flex: 1,
    borderRadius: 27,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userTextCol: {
    flex: 1,
    justifyContent: 'center',
  },
  displayName: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 19,
    lineHeight: 26,
    color: '#111827',
  },
  loginHint: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    lineHeight: 16,
    color: '#4B5563',
    marginTop: 2,
  },
  statsSection: {
    paddingTop: 6,
    paddingBottom: 4,
  },
  roleTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    lineHeight: 20,
    color: '#0F766E',
    marginBottom: 12,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  statValueGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  statNumber: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 23,
    lineHeight: 28,
    color: '#0F766E',
  },
  statUnit: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
    color: '#6B7280',
  },
  statDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#E5E7EB',
  },
  whiteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  loginPromptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  featureIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTextCol: {
    flex: 1,
    gap: 3,
  },
  featureTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  featureTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    lineHeight: 20,
    color: '#111827',
  },
  featureSubtitle: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    lineHeight: 17,
    color: '#6B7280',
  },
  featureSubtitleError: {
    color: '#B91C1C',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 11,
    lineHeight: 15,
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginLeft: 66,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  utilityTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  utilityTitle: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 15,
    lineHeight: 20,
    color: '#111827',
  },
  redDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#EF4444',
  },
  utilityRightText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
    color: '#9CA3AF',
    maxWidth: 155,
  },
  utilityDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginLeft: 50,
  },
  signOutCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  signOutText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 15,
    lineHeight: 20,
    color: '#DC2626',
  },
  rowPressedBg: {
    backgroundColor: '#F9FAFB',
  },
  pressedOpacity: {
    opacity: 0.72,
  },
  disabledOpacity: {
    opacity: 0.6,
  },
});
