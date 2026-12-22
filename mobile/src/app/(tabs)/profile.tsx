import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';

import { AgriColors } from '../../constants/theme';
import { useAuth } from '../../features/auth/AuthProvider';

export default function ProfileTab() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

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
    <View style={styles.container}>
      <Card style={styles.card}>
        <Card.Title
          title="Tài khoản"
          subtitle={user?.email ?? 'Hồ sơ Nông dân / Đối tác bay'}
        />
        <Card.Content style={styles.content}>
          <Text variant="bodyMedium">
            {user?.email
              ? `Đang đăng nhập với ${user.email}`
              : 'Đăng nhập tài khoản để quản lý vườn hoặc đăng ký trở thành đối tác vận hành drone.'}
          </Text>

          <Button
            mode="outlined"
            textColor={AgriColors.primary}
            onPress={() => router.push('/partner/flight-profile' as never)}
          >
            Trở thành đối tác / Hồ sơ bay
          </Button>

          {user ? (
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
          ) : (
            <Button mode="contained" onPress={() => router.push('/(auth)/login')}>
              Mở màn hình Đăng nhập
            </Button>
          )}
        </Card.Content>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: AgriColors.background },
  card: { backgroundColor: AgriColors.surface },
  content: { gap: 12 },
});
