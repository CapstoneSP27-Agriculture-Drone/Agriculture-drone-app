/**
 * Semantic UI tokens for new and touched code. Existing screens keep their own colours; when you touch a
 * style, prefer a token from here instead of another raw hex. Every text colour below is at least 4.5:1
 * on white, every status colour at least 4.5:1 on its own `*Soft` background.
 */
export const UI = {
  /** Minimum comfortable touch target: 44 pt (iOS) and 48 dp (Android) are both met by padding + hitSlop. */
  minTarget: 44,
  /** Body-level text never goes below this. Captions and badges included. */
  minFontSize: 12,
  icon: { sm: 16, md: 20, lg: 24 },
  radius: { sm: 8, md: 12, lg: 16, pill: 999 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  color: {
    text: '#1C1B1F',
    /** 7.5:1 on white. Use for secondary copy instead of light greys. */
    textMuted: '#4B5563',
    /** 5.4:1 on white, >= 4.8:1 on every light surface the app uses. Lightest grey allowed for text: hints, timestamps. */
    textSubtle: '#5F6B7A',
    surface: '#FFFFFF',
    surfaceMuted: '#F3F4F6',
    border: '#D1D5DB',
    success: '#15803D',
    successSoft: '#DCFCE7',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B91C1C',
    /** Error text on white or a light surface (5.6:1). */
    dangerText: '#C62828',
    dangerSoft: '#FEE2E2',
    skeleton: '#E5E7EB',
  },
} as const;
