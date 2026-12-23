import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';

import { fetchMyUser, type KycStatus, type UserRole } from '../../api/user';
import { AgriColors } from '../../constants/theme';
import { useAuth } from '../../features/auth/AuthProvider';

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

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Card style={styles.card}>
        <Card.Title
          title={me?.fullName || user?.email || user?.phone || 'Tài khoản người dùng'}
          subtitle={
            isAuthenticated
              ? `Vai trò: ${roleLabelVietnamese(me?.role)} • ${me?.phone || me?.email || user?.email || ''}`
              : 'Hồ sơ Nông dân / Đối tác bay'
          }
        />
        <Card.Content style={styles.content}>
          {!isAuthenticated ? (
            <>
              <Text variant="bodyMedium">
                Đăng nhập tài khoản để xác thực căn cước, quản lý ruộng vườn hoặc đăng ký trở thành đối tác vận hành máy bay.
              </Text>
              <Button
                mode="contained"
                buttonColor={AgriColors.primary}
                onPress={() => router.push('/(auth)/login')}
              >
                Mở màn hình Đăng nhập
              </Button>
            </>
          ) : (
            <>
              <Pressable
                onPress={() => router.push('/kyc' as never)}
                style={[styles.kycRow, { backgroundColor: kyc.bg, borderColor: kyc.border }]}
              >
                <Ionicons name="shield-checkmark-outline" size={20} color={kyc.text} />
                <View style={{ flex: 1 }}>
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
                mode="contained"
                buttonColor={AgriColors.primary}
                textColor="#FFFFFF"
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
            </>
          )}
        </Card.Content>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: AgriColors.background },
  scrollContent: { padding: 16, gap: 14 },
  card: {
    backgroundColor: AgriColors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  content: { gap: 12 },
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
});
