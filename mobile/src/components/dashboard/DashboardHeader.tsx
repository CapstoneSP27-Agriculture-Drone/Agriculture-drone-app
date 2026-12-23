import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { UI } from '../../ui/tokens';

export interface DashboardHeaderProps {
  /** Hiển thị chấm thông báo mới màu ngọc (#2DD4BF) trên biểu tượng chuông. */
  hasUnreadNotifications?: boolean;
  onNotificationPress?: () => void;
  onMenuPress?: () => void;
}

export function DashboardHeader({
  hasUnreadNotifications = false,
  onNotificationPress,
  onMenuPress,
}: DashboardHeaderProps) {
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thông báo"
        onPress={onNotificationPress}
        style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
      >
        <Ionicons name="notifications-outline" size={22} color={UI.color.primary} />
        {hasUnreadNotifications ? <View style={styles.unreadDot} /> : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Trình đơn"
        onPress={onMenuPress}
        style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
      >
        <Ionicons name="menu-outline" size={24} color={UI.color.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 12,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: UI.color.surface,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  iconButtonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.97 }],
  },
  unreadDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: UI.color.accent,
    borderWidth: 1.5,
    borderColor: UI.color.primary,
  },
});
