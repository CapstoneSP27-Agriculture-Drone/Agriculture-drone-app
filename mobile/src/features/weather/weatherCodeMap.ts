import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface WeatherVisual {
  icon: IoniconName;
  label: string;
  tintLight: string;
  tintDark: string;
}

/**
 * Maps Open-Meteo WMO weather interpretation codes (0–99) + isDay
 * to concise Vietnamese descriptions and Ionicons symbols.
 */
export function getWeatherVisual(code: number, isDay: boolean): WeatherVisual {
  // 0: Clear sky
  if (code === 0) {
    return isDay
      ? { icon: 'sunny', label: 'Trời quang', tintLight: '#F59E0B', tintDark: '#FDE047' }
      : { icon: 'moon', label: 'Trời quang', tintLight: '#334155', tintDark: '#E0F2FE' };
  }

  // 1–2: Mainly clear / partly cloudy
  if (code === 1 || code === 2) {
    return isDay
      ? { icon: 'partly-sunny', label: 'Ít mây', tintLight: '#F59E0B', tintDark: '#FEF08A' }
      : { icon: 'cloudy-night', label: 'Ít mây', tintLight: '#475569', tintDark: '#E0F2FE' };
  }

  // 3: Overcast
  if (code === 3) {
    return { icon: 'cloudy', label: 'Nhiều mây', tintLight: '#64748B', tintDark: '#F1F5F9' };
  }

  // 45, 48: Fog
  if (code === 45 || code === 48) {
    return { icon: 'cloud-outline', label: 'Sương mù', tintLight: '#64748B', tintDark: '#E2E8F0' };
  }

  // 51–57: Drizzle
  if (code >= 51 && code <= 57) {
    return { icon: 'rainy-outline', label: 'Mưa phùn', tintLight: '#0284C7', tintDark: '#BAE6FD' };
  }

  // 61–67, 80–82: Rain / Rain showers
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { icon: 'rainy', label: 'Có mưa', tintLight: '#0284C7', tintDark: '#BAE6FD' };
  }

  // 71–77, 85–86: Snow
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { icon: 'snow', label: 'Tuyết rơi', tintLight: '#0EA5E9', tintDark: '#E0F2FE' };
  }

  // 95–99: Thunderstorm
  if (code >= 95 && code <= 99) {
    return { icon: 'thunderstorm', label: 'Mưa dông', tintLight: '#4F46E5', tintDark: '#FDE047' };
  }

  return isDay
    ? { icon: 'partly-sunny', label: 'Nhiều mây', tintLight: '#64748B', tintDark: '#F8FAFC' }
    : { icon: 'cloudy-night', label: 'Nhiều mây', tintLight: '#475569', tintDark: '#E2E8F0' };
}
