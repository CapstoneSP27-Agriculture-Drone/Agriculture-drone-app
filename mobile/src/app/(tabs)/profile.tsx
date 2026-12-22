import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';

import { AgriColors } from '../../constants/theme';

export default function ProfileTab() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Card style={styles.card}>
        <Card.Title title="Tài khoản" subtitle="Hồ sơ Nông dân / Đối tác bay" />
        <Card.Content style={styles.content}>
          <Text variant="bodyMedium">
            Đăng nhập tài khoản để quản lý vườn hoặc đăng ký trở thành đối tác vận hành drone.
          </Text>
          <Button mode="contained" onPress={() => router.push('/(auth)/login')}>
            Mở màn hình Đăng nhập
          </Button>
          <Button
            mode="outlined"
            textColor={AgriColors.primary}
            onPress={() => router.push('/partner/flight-profile' as never)}
          >
            Trở thành đối tác / Hồ sơ bay
          </Button>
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
