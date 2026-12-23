import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { UI } from '../../ui/tokens';

export interface StatisticItemProps {
  /** Large numerical value (defaults to placeholder "--"). */
  value?: string;
  /** Optional measurement unit displayed next to the value (e.g. "ha", "h"). */
  unit?: string;
  /** Smaller descriptive label below the value. */
  label: string;
  style?: StyleProp<ViewStyle>;
}

export function StatisticItem({ value = '--', unit, label, style }: StatisticItemProps) {
  return (
    <View style={[styles.card, style]}>
      <View style={styles.valueRow}>
        <Text
          style={styles.value}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {value}
        </Text>
        {unit ? (
          <Text style={styles.unit} numberOfLines={1}>
            {unit}
          </Text>
        ) : null}
      </View>

      <Text style={styles.label} numberOfLines={2} ellipsizeMode="tail">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0,
    minHeight: 88,
    backgroundColor: UI.color.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 3,
    maxWidth: '100%',
  },
  value: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: UI.color.primary,
    flexShrink: 1,
  },
  unit: {
    fontSize: 12,
    fontWeight: '600',
    color: UI.color.textMuted,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: UI.color.textSubtle,
    textAlign: 'center',
    lineHeight: 16,
  },
});
