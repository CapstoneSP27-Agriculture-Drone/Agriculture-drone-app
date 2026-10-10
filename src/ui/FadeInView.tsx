import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

import { Motion } from './motion';

const MAX_STAGGERED = 8;

/**
 * Entrance for a block that appears together with its siblings (cards, list rows): fades in while rising 8 px.
 * Plays once, when the view mounts, so a re-render caused by polling never replays it. Pass the row `index`
 * to stagger siblings by 40 ms (capped, so the tail of a long list is never delayed). With "reduce motion" on,
 * it shows immediately.
 *
 * Do not use it for things users see dozens of times a day or for anything that must be tappable at once.
 */
export function FadeInView({
  index = 0,
  style,
  children,
}: {
  index?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const entering = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 8 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: Motion.easeOut },
  })
    .duration(Motion.duration.enter)
    .delay(Math.min(index, MAX_STAGGERED) * Motion.stagger)
    .reduceMotion(Motion.reduceMotion);

  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}
