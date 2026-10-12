import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import type { AuthPalette } from '../../constants/theme';
import { UI } from '../tokens';

export type TrustItem = { icon: keyof typeof Ionicons.glyphMap; label: string };

/** Three short promises under the form, taken from the product rules (BRD: fast, transparent, verified). */
export function TrustRow({ items, palette }: { items: readonly TrustItem[]; palette: AuthPalette }) {
  return (
    <View style={styles.row} accessibilityRole="summary">
      {items.map((item) => (
        <View key={item.label} style={styles.item}>
          <View style={[styles.badge, { backgroundColor: palette.soft }]}>
            <Ionicons name={item.icon} size={UI.icon.lg - 2} color={palette.ink} accessible={false} />
          </View>
          <Text style={styles.label} maxFontSizeMultiplier={1.3}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  item: { alignItems: 'center', flex: 1, gap: 8 },
  badge: { alignItems: 'center', borderRadius: UI.radius.pill, height: 44, justifyContent: 'center', width: 44 },
  label: { color: UI.color.textMuted, fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
