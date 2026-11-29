/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

//import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

/**
 * Brand tokens for the two authentication journeys.
 * Keep role-specific colors here so phone, OTP and role-selection screens
 * always stay in sync.
 */
export const AuthPalettes = {
  customer: {
    /** Brand orange: hero block, borders, decoration. White text on it is only 2.8:1, so never put text on it. */
    accent: '#F97316',
    accentPressed: '#EA580C',
    soft: '#FFF7ED',
    border: 'rgba(249, 115, 22, 0.32)',
    muted: 'rgba(249, 115, 22, 0.12)',
    /** Button fill (white label 4.6:1). */
    cta: '#D2450B',
    ctaPressed: '#B93A08',
    /** Orange used as text or an icon on white / `soft` (>= 4.8:1). */
    ink: '#C2410C',
  },
  partner: {
    accent: '#2563EB',
    accentPressed: '#1D4ED8',
    soft: '#EFF6FF',
    border: 'rgba(37, 99, 235, 0.32)',
    muted: 'rgba(37, 99, 235, 0.12)',
    cta: '#2563EB',
    ctaPressed: '#1D4ED8',
    ink: '#1D4ED8',
  },
} as const;

export type AuthPalette = (typeof AuthPalettes)[keyof typeof AuthPalettes];

export const AuthNeutralColors = {
  white: '#FFFFFF',
  text: '#1C1B1F',
  textSecondary: '#49454F',
  placeholder: 'rgba(73, 69, 79, 0.50)',
  outline: 'rgba(121, 116, 126, 0.50)',
  disabledBackground: 'rgba(121, 116, 126, 0.60)',
  disabledText: '#49454F',
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
