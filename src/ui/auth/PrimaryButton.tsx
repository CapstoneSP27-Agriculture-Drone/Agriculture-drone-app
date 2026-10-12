import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useEffect } from 'react';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { AuthPalette } from '../../constants/theme';
import { Motion } from '../motion';
import { Tap } from '../Tap';
import { UI } from '../tokens';

const DISABLED_BG = '#E7E9EE';
const DISABLED_TEXT = '#6B7280';

/**
 * The one big call-to-action of the sign-in flow. While the form is incomplete it is a quiet grey; the moment it
 * becomes valid it fades to the role colour in 160 ms (never an instant swap). The fill is `palette.cta`, chosen so
 * the white label stays at 4.5:1 or better; the lighter brand orange would not.
 */
export function PrimaryButton({
  label,
  loadingLabel,
  onPress,
  palette,
  enabled,
  loading = false,
  accessibilityLabel,
}: {
  label: string;
  loadingLabel?: string;
  onPress: () => void;
  palette: AuthPalette;
  enabled: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}) {
  const active = enabled || loading;
  const progress = useSharedValue(active ? 1 : 0);

  useEffect(() => {
    progress.set(
      withTiming(active ? 1 : 0, {
        duration: Motion.duration.release,
        easing: Motion.easeOut,
        reduceMotion: Motion.reduceMotion,
      }),
    );
  }, [active, progress]);

  const surface = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [DISABLED_BG, palette.cta]),
    shadowOpacity: interpolate(progress.value, [0, 1], [0, 0.22]),
    elevation: interpolate(progress.value, [0, 1], [0, 4]),
  }));
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [DISABLED_TEXT, '#FFFFFF']),
  }));

  return (
    <Tap
      onPress={onPress}
      disabled={!enabled || loading}
      haptic
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !enabled || loading, busy: loading }}
      style={[styles.touch, { shadowColor: palette.cta }]}
    >
      <Animated.View style={[styles.surface, surface]}>
        {loading ? (
          <View style={styles.row}>
            <ActivityIndicator color="#FFFFFF" size="small" />
            {loadingLabel ? (
              <Animated.Text style={[styles.label, { color: '#FFFFFF' }]} maxFontSizeMultiplier={1.3}>
                {loadingLabel}
              </Animated.Text>
            ) : null}
          </View>
        ) : (
          <Animated.Text style={[styles.label, labelStyle]} maxFontSizeMultiplier={1.3}>
            {label}
          </Animated.Text>
        )}
      </Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  touch: {
    borderRadius: UI.radius.lg,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  surface: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: UI.radius.lg,
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  label: { fontSize: 17, fontWeight: '700', letterSpacing: 0.2, textAlign: 'center' },
});
