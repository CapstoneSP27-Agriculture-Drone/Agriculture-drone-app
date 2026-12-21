import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { UI } from '../../ui/tokens';

export interface DashboardHeaderProps {
  /** Shows a subtle green indicator dot on the notification bell when true. */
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
        accessibilityLabel="Notifications"
        onPress={onNotificationPress}
        style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
      >
        <Ionicons name="notifications-outline" size={22} color={UI.color.text} />
        {hasUnreadNotifications ? <View style={styles.unreadDot} /> : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Menu"
        onPress={onMenuPress}
        style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
      >
        <Ionicons name="menu-outline" size={24} color={UI.color.text} />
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
    borderColor: '#E5E7EB',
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
    top: 10,
    right: 11,
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: '#16A34A',
  },
});
