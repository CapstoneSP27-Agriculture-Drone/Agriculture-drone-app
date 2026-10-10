import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { StyleSheet, Text, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AuthPalettes } from '../constants/theme';
import { Motion } from './motion';
import { Tap } from './Tap';
import { UI } from './tokens';

type IconName = keyof typeof Ionicons.glyphMap;

/** Placeholder block shown while data loads. Keeps the layout in place, so nothing jumps when content arrives. */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = UI.radius.sm,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const pulse = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    const half = Motion.duration.skeleton / 2;
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: half, easing: Easing.linear }),
        withTiming(0, { duration: half, easing: Easing.linear }),
      ),
      -1,
    );
  }, [pulse, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: reduceMotion ? 0.8 : 0.55 + pulse.value * 0.45 }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: UI.color.skeleton }, style, animatedStyle]}
    />
  );
}

/** Nothing to show yet: say why, and offer the next step instead of leaving a blank screen. */
export function EmptyState({
  icon = 'file-tray-outline',
  title,
  message,
  actionLabel,
  onAction,
  accent = AuthPalettes.customer.accent,
}: {
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  accent?: string;
}) {
  return (
    <View style={styles.wrap} accessible accessibilityLabel={message ? `${title}. ${message}` : title}>
      <View style={[styles.iconWrap, { backgroundColor: `${accent}1F` }]}>
        <Ionicons name={icon} size={28} color={accent} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Tap style={[styles.action, { backgroundColor: accent }]} onPress={onAction} accessibilityLabel={actionLabel}>
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

/** Something failed. The message is announced to screen readers and the user can retry in place. */
export function ErrorState({
  title = 'Không tải được dữ liệu',
  message = 'Kiểm tra kết nối mạng rồi thử lại.',
  onRetry,
  accent = AuthPalettes.customer.accent,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  accent?: string;
}) {
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${title}. ${message}`}
    >
      <View style={[styles.iconWrap, { backgroundColor: UI.color.dangerSoft }]}>
        <Ionicons name="cloud-offline-outline" size={28} color={UI.color.danger} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry ? (
        <Tap style={[styles.action, { backgroundColor: accent }]} onPress={onRetry} accessibilityLabel="Thử lại">
          <Text style={styles.actionText}>Thử lại</Text>
        </Tap>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: UI.space.xxl, paddingHorizontal: UI.space.xl, gap: UI.space.sm },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: UI.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: UI.space.xs,
  },
  title: { fontSize: 16, fontWeight: '700', color: UI.color.text, textAlign: 'center' },
  message: { fontSize: 14, lineHeight: 20, color: UI.color.textMuted, textAlign: 'center' },
  action: {
    minHeight: UI.minTarget,
    paddingHorizontal: UI.space.xl,
    borderRadius: UI.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: UI.space.md,
  },
  actionText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
