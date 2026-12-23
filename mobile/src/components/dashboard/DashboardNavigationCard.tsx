import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { UI } from '../../ui/tokens';

export type DashboardIconName = ComponentProps<typeof Ionicons>['name'];

export interface DashboardNavigationCardProps {
  iconName?: DashboardIconName;
  title: string;
  description: string;
  onPress?: () => void;
}

export function DashboardNavigationCard({
  iconName = 'ellipse-outline',
  title,
  description,
  onPress,
}: DashboardNavigationCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.iconContainer}>
        <Ionicons name={iconName} size={20} color={UI.color.primary} />
      </View>

      <View style={styles.textContainer}>
        <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
          {title}
        </Text>
        <Text style={styles.description} numberOfLines={2} ellipsizeMode="tail">
          {description}
        </Text>
      </View>

      <Ionicons name="chevron-forward" size={18} color={UI.color.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: UI.color.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  cardPressed: {
    backgroundColor: UI.color.primarySoft,
    borderColor: UI.color.accent,
    transform: [{ scale: 0.99 }],
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: UI.color.primarySoft,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  description: {
    fontSize: 13,
    color: UI.color.textSubtle,
    lineHeight: 18,
  },
});
