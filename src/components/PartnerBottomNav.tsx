import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../ui/Tap';

import { AuthPalettes } from '../constants/theme';
import { useResponsiveLayout } from '../hooks/use-responsive-layout';

export type PartnerTab = 'home' | 'income' | 'reviews' | 'profile';

const TABS: Array<{ key: PartnerTab; label: string; icon: keyof typeof Ionicons.glyphMap; route: string }> = [
  { key: 'home', label: 'Cứu hộ', icon: 'construct', route: '/(mechanic)/dashboard' },
  { key: 'income', label: 'Thu nhập', icon: 'wallet-outline', route: '/(mechanic)/income' },
  { key: 'reviews', label: 'Đánh giá', icon: 'star-outline', route: '/(mechanic)/reviews' },
  { key: 'profile', label: 'Hồ sơ', icon: 'person-outline', route: '/(mechanic)/profile' },
];

export default function PartnerBottomNav({ active, homeRoute }: { active: PartnerTab; homeRoute?: string }) {
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const accent = AuthPalettes.partner.accent;

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={[styles.row, layout.contentStyle, { paddingHorizontal: layout.gutter }]}>
      {TABS.map((tab) => {
        const selected = tab.key === active;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.item}
            onPress={() => router.replace((tab.key === 'home' && homeRoute ? homeRoute : tab.route) as never)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
          >
            <View style={[styles.iconWrap, selected && { backgroundColor: AuthPalettes.partner.soft }]}>
              <Ionicons name={tab.icon} size={21} color={selected ? accent : '#98A2B3'} />
            </View>
            <Text maxFontSizeMultiplier={1.5} style={[styles.label, selected && { color: accent, fontWeight: '800' }]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
    borderTopColor: '#EAECF0',
    backgroundColor: '#FFFFFF',
    paddingTop: 8,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-around' },
  item: { flex: 1, minHeight: 44, alignItems: 'center', gap: 2 },
  iconWrap: { minWidth: 42, minHeight: 30, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, color: '#98A2B3', fontWeight: '600', textAlign: 'center' },
});
