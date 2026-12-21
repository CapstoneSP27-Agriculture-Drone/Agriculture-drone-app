import { StyleSheet, View } from 'react-native';
import { Card, Text } from 'react-native-paper';

import { AgriColors } from '../../constants/theme';

export default function HomeTab() {
  return (
    <View style={styles.container}>
      <Card style={styles.card}>
        <Card.Title title="AgriDrone" subtitle="Bộ khung Mobile sẵn sàng phát triển" />
        <Card.Content>
          <Text variant="bodyMedium">
            Màn hình Trang chủ (placeholder) cho Nông dân & Phi công.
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
