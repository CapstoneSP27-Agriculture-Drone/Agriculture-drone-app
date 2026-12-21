import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';

import { AgriColors } from '../../constants/theme';

export default function ProfileTab() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Card style={styles.card}>
        <Card.Title title="Tài khoản" subtitle="Hồ sơ Nông dân / Phi công" />
        <Card.Content style={styles.content}>
          <Text variant="bodyMedium">Chưa đăng nhập phiên Supabase Auth.</Text>
          <Button mode="contained" onPress={() => router.push('/(auth)/login')}>
            Mở màn hình Đăng nhập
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
