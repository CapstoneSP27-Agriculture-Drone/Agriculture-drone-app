import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Motion } from '../motion';

/**
 * Entrance for a block of the sign-in sheet: fades in while rising 8 px, once, when it mounts. Siblings pass
 * `index` to stagger by 40 ms. Only opacity and transform change, so the block keeps its place in the layout the
 * whole time (Reanimated's `entering` prop takes the view out of the flow on web). With "reduce motion" on it
 * is shown at once. Never wrap something the user must tap straight away (the form fields).
 */
export function Reveal({ index = 0, style, children }: { index?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(
      withDelay(
        index * Motion.stagger,
        withTiming(1, { duration: Motion.duration.enter, easing: Motion.easeOut, reduceMotion: Motion.reduceMotion }),
      ),
    );
  }, [index, progress]);

  const animated = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: (1 - progress.get()) * 8 }],
  }));

  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}
