import { StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';

import { AgriColors } from '../../constants/theme';

export default function MapTab() {
  return (
    <View style={styles.container}>
      <Card style={styles.card}>
        <Card.Title title="Bản đồ GPS" subtitle="MapLibre GL Native & Realtime Tracking" />
        <Card.Content>
          <Text variant="bodyMedium">
            Bản đồ vùng bay, tọa độ thửa ruộng và vị trí Drone realtime sẽ tích hợp tại đây.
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
