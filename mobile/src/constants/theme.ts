import { Platform } from 'react-native';
import { MD3LightTheme, type MD3Theme } from 'react-native-paper';

export const AgriColors = {
  primary: '#15803D',
  primaryDark: '#166534',
  primarySoft: '#DCFCE7',
  secondary: '#0369A1',
  secondarySoft: '#E0F2FE',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  text: '#0F172A',
  textSecondary: '#475569',
  border: '#E2E8F0',
  danger: '#B91C1C',
  warning: '#B45309',
} as const;

export const agriDroneTheme: MD3Theme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: AgriColors.primary,
    onPrimary: '#FFFFFF',
    primaryContainer: AgriColors.primarySoft,
    onPrimaryContainer: AgriColors.primaryDark,
    secondary: AgriColors.secondary,
    onSecondary: '#FFFFFF',
    secondaryContainer: AgriColors.secondarySoft,
    background: AgriColors.background,
    surface: AgriColors.surface,
    error: AgriColors.danger,
  },
};

export const Colors = {
  light: {
    text: AgriColors.text,
    background: AgriColors.background,
    backgroundElement: '#F1F5F9',
    backgroundSelected: '#E2E8F0',
    textSecondary: AgriColors.textSecondary,
  },
  dark: {
    text: '#F8FAFC',
    background: '#0F172A',
    backgroundElement: '#1E293B',
    backgroundSelected: '#334155',
    textSecondary: '#94A3B8',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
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
