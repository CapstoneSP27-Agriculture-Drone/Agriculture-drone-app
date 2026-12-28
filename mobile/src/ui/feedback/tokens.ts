import type { Ionicons } from '@expo/vector-icons';

import { AgriColors } from '../../constants/theme';

export type FeedbackVariant = 'success' | 'error' | 'danger' | 'warning' | 'info';

export interface SemanticVariantPalette {
  accent: string;
  iconBg: string;
  confirmBg: string;
  defaultIcon: keyof typeof Ionicons.glyphMap;
}

export const FEEDBACK_SURFACES = {
  cardBg: '#FFFFFF',
  titleText: '#111827',
  bodyText: '#374151',
  border: '#E5E7EB',
  cancelBg: '#F3F4F6',
  cancelText: '#374151',
  backdrop: 'rgba(0, 0, 0, 0.45)',
  handleBar: '#D1D5DB',
} as const;

export const SEMANTIC_PALETTE: Record<FeedbackVariant, SemanticVariantPalette> = {
  success: {
    accent: '#16A34A',
    iconBg: '#DCFCE7',
    confirmBg: '#16A34A',
    defaultIcon: 'checkmark-circle',
  },
  error: {
    accent: '#DC2626',
    iconBg: '#FEE2E2',
    confirmBg: '#DC2626',
    defaultIcon: 'alert-circle',
  },
  danger: {
    accent: '#DC2626',
    iconBg: '#FEE2E2',
    confirmBg: '#DC2626',
    defaultIcon: 'alert-circle',
  },
  warning: {
    accent: '#D97706',
    iconBg: '#FEF3C7',
    confirmBg: '#D97706',
    defaultIcon: 'warning',
  },
  info: {
    accent: '#2563EB',
    iconBg: '#DBEAFE',
    confirmBg: AgriColors.primary,
    defaultIcon: 'information-circle',
  },
};
