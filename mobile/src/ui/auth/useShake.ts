import { useCallback } from 'react';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { Motion } from '../motion';

/**
 * A short sideways shake (about 240 ms) for a field that was just rejected. It only supports the error text,
 * which stays visible either way, so it is skipped entirely when the user asked for reduced motion.
 */
export function useShake() {
  const x = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const shake = useCallback(() => {
    if (reduceMotion) return;
    const step = (to: number, duration: number) => withTiming(to, { duration, easing: Motion.easeOut });
    x.value = withSequence(step(-8, 50), step(8, 70), step(-5, 60), step(0, 60));
  }, [reduceMotion, x]);

  return { style, shake };
}
