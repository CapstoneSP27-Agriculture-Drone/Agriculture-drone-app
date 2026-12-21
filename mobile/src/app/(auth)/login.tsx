import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AgriColors } from '../../constants/theme';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text variant="headlineMedium" style={styles.title}>
          AgriDrone
        </Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          Đăng nhập bằng Supabase Auth (Skeleton)
        </Text>

        <Card style={styles.card}>
          <Card.Content style={styles.form}>
            <TextInput
              label="Email / Số điện thoại"
              mode="outlined"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
            />
            <TextInput
              label="Mật khẩu"
              mode="outlined"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <Button mode="contained" onPress={() => router.replace('/(tabs)')}>
              Tiếp tục vào ứng dụng
            </Button>
          </Card.Content>
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: AgriColors.background },
  content: { flex: 1, justifyContent: 'center', padding: 20, gap: 12 },
  title: { textAlign: 'center', fontWeight: '700', color: AgriColors.primary },
  subtitle: { textAlign: 'center', color: AgriColors.textSecondary, marginBottom: 8 },
  card: { backgroundColor: AgriColors.surface },
  form: { gap: 12 },
});
