import { StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';

import { AgriColors } from '../../constants/theme';

export default function BookingsTab() {
  return (
    <View style={styles.container}>
      <Card style={styles.card}>
        <Card.Title title="Lịch bay" subtitle="Đặt lịch & theo dõi đơn bay" />
        <Card.Content>
          <Text variant="bodyMedium">
            Danh sách lịch bay phun thuốc / rải hạt sẽ được tích hợp tại đây.
          </Text>
        </Card.Content>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: AgriColors.background },
  card: { backgroundColor: AgriColors.surface },
});
