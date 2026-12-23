import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';

import { fetchMyUser, type KycStatus } from '../../api/user';
import { AgriColors } from '../../constants/theme';
import { useAuth } from '../../features/auth/AuthProvider';

function kycBadge(status?: KycStatus) {
  switch (status) {
    case 'APPROVED':
      return { label: 'KYC: Đã duyệt', bg: '#ECFDF5', text: '#15803D' };
    case 'PENDING':
      return { label: 'KYC: Chờ duyệt', bg: '#FEF3C7', text: '#B45309' };
    case 'REJECTED':
      return { label: 'KYC: Từ chối (Cần gửi lại)', bg: '#FEE2E2', text: '#B91C1C' };
    default:
      return { label: 'KYC: Chưa xác thực', bg: '#F3F4F6', text: '#4B5563' };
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
        text2: 'Hẹn gặp lại bạn trên AgriDrone.',
      });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Card style={styles.card}>
        <Card.Title
          title={me?.fullName || user?.email || user?.phone || 'Tài khoản AgriDrone'}
          subtitle={
            isAuthenticated
              ? `Vai trò: ${me?.role ?? 'FARMER'} • ${me?.phone || me?.email || user?.email || ''}`
              : 'Hồ sơ Nông dân / Đối tác bay'
          }
        />
        <Card.Content style={styles.content}>
          {!isAuthenticated ? (
            <>
              <Text variant="bodyMedium">
                Đăng nhập tài khoản để xác thực KYC, quản lý vườn hoặc đăng ký trở thành đối tác vận hành drone.
              </Text>
              <Button mode="contained" onPress={() => router.push('/(auth)/login')}>
                Mở màn hình Đăng nhập
              </Button>
            </>
          ) : (
            <>
              <Pressable
                onPress={() => router.push('/kyc' as never)}
                style={[styles.kycRow, { backgroundColor: kyc.bg }]}
              >
                <Ionicons name="shield-checkmark-outline" size={20} color={kyc.text} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.kycLabel, { color: kyc.text }]}>{kyc.label}</Text>
                  {me?.kycStatus === 'REJECTED' && me.kycNote ? (
                    <Text style={styles.kycSub}>Lý do: {me.kycNote}</Text>
                  ) : (
                    <Text style={styles.kycSub}>CCCD 2 mặt & ảnh chân dung</Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={18} color={kyc.text} />
              </Pressable>

              <Button
                mode="contained"
                buttonColor={AgriColors.primary}
                onPress={() => router.push('/kyc' as never)}
              >
                Xác thực danh tính KYC
              </Button>

              <Button
                mode="outlined"
                textColor={AgriColors.primary}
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
  card: { backgroundColor: AgriColors.surface, borderRadius: 16 },
  content: { gap: 12 },
  kycRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
  },
  kycLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  kycSub: {
    fontSize: 12,
    color: '#4B5563',
  },
});
