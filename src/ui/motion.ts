import { Easing, ReduceMotion } from 'react-native-reanimated';

/**
 * Motion language shared by every screen. Same curve the auth screens already use.
 *  - Strong ease-out: movement starts immediately, so the UI feels like it heard the finger.
 *  - Short: press 120 ms, enter 220 ms. Nothing a user sees dozens of times a day runs longer than 300 ms.
 *  - Exit faster than enter; the system responds quickly, the user decides slowly.
 *  - Always follows the system "reduce motion" setting.
 */
export const Motion = {
  easeOut: Easing.bezier(0.23, 1, 0.32, 1),
  easeInOut: Easing.bezier(0.77, 0, 0.175, 1),
  duration: {
    press: 120,
    release: 160,
    enter: 220,
    exit: 160,
    /** One full pulse of a loading skeleton. Constant motion, so linear. */
    skeleton: 1200,
  },
  press: { scale: 0.97 },
  /** Delay between siblings entering together. Keep it short or the screen feels slow. */
  stagger: 40,
  reduceMotion: ReduceMotion.System,
} as const;
