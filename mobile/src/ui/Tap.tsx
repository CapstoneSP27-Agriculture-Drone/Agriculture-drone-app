import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Motion } from './motion';
import { UI } from './tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Never widen a hit area by more than this per side, so neighbouring controls don't overlap. */
const MAX_SLOP = 12;

export type TapProps = Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Opacity while pressed. Same meaning as TouchableOpacity's `activeOpacity`. */
  activeOpacity?: number;
  /** Scale while pressed (1 turns the scale off). Reduced-motion users never get the scale. */
  pressScale?: number;
  /** Light haptic tick on press. Reserve it for primary, committing actions (confirm, accept, pay). */
  haptic?: boolean;
};

/**
 * Drop-in replacement for TouchableOpacity with the feedback every pressable should have:
 *  - presses in/out in ~120/160 ms with a strong ease-out, scale 0.97 + a small opacity dip (transform only,
 *    so neighbouring layout never moves);
 *  - the touch area is widened to at least 44 pt when the visible control is smaller;
 *  - role "button" and the disabled state are exposed to screen readers.
 */
export function Tap({
  children,
  style,
  activeOpacity = 0.85,
  pressScale = Motion.press.scale,
  haptic = false,
  disabled,
  hitSlop,
  onLayout,
  onPress,
  onPressIn,
  onPressOut,
  accessibilityRole = 'button',
  accessibilityState,
  ...rest
}: TapProps) {
  const pressed = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const [slop, setSlop] = useState<{ x: number; y: number } | null>(null);

  // A screen may dim a control itself (e.g. a disabled CTA); keep that as the resting opacity.
  const flat = StyleSheet.flatten(style);
  const restingOpacity = typeof flat?.opacity === 'number' ? flat.opacity : 1;

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: restingOpacity * (1 - pressed.value * (1 - activeOpacity)),
    transform: [{ scale: reduceMotion ? 1 : 1 - pressed.value * (1 - pressScale) }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const x = Math.min(MAX_SLOP, Math.max(0, Math.ceil((UI.minTarget - width) / 2)));
    const y = Math.min(MAX_SLOP, Math.max(0, Math.ceil((UI.minTarget - height) / 2)));
    setSlop((prev) => {
      if (x === 0 && y === 0) return prev === null ? prev : null;
      return prev && prev.x === x && prev.y === y ? prev : { x, y };
    });
    onLayout?.(event);
  };

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      hitSlop={hitSlop ?? (slop ? { top: slop.y, bottom: slop.y, left: slop.x, right: slop.x } : undefined)}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      onLayout={handleLayout}
      onPressIn={(event) => {
        pressed.value = withTiming(1, {
          duration: Motion.duration.press,
          easing: Motion.easeOut,
          reduceMotion: Motion.reduceMotion,
        });
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        pressed.value = withTiming(0, {
          duration: Motion.duration.release,
          easing: Motion.easeOut,
          reduceMotion: Motion.reduceMotion,
        });
        onPressOut?.(event);
      }}
      onPress={(event) => {
        if (haptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress?.(event);
      }}
      style={[style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}
