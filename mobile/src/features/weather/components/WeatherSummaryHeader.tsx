import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { Typography } from '../../../constants/typography';
import type { WeatherPermissionState, WeatherSnapshot } from '../types';
import { formatPrecipitation, formatWindSpeed } from '../weatherService';
import { WeatherStatusIcon } from './WeatherStatusIcon';

function isCurrentlyRaining(precipitationMm: number, weatherCode: number): boolean {
  if (Number.isFinite(precipitationMm) && precipitationMm >= 0.1) {
    return true;
  }
  // WMO codes: drizzle (51-57), rain (61-67), rain showers (80-82), thunderstorm (95-99)
  return (
    (weatherCode >= 51 && weatherCode <= 67) ||
    (weatherCode >= 80 && weatherCode <= 82) ||
    (weatherCode >= 95 && weatherCode <= 99)
  );
}

interface WeatherSummaryHeaderProps {
  data: WeatherSnapshot | null;
  isLoading: boolean;
  permissionState: WeatherPermissionState;
  error: string | null;
  variant: 'light' | 'dark';
  showChevron?: boolean;
  onRetry: () => void;
  onOpenSettings: () => void;
}

export function WeatherSummaryHeader({
  data,
  isLoading,
  permissionState,
  error,
  variant,
  showChevron = false,
  onRetry,
  onOpenSettings,
}: WeatherSummaryHeaderProps) {
  const isDark = variant === 'dark';
  const primaryText = isDark ? '#FFFFFF' : '#111827';
  const secondaryText = isDark ? 'rgba(255, 255, 255, 0.88)' : '#374151';
  const mutedText = isDark ? 'rgba(255, 255, 255, 0.72)' : '#6B7280';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.45)' : '#9CA3AF';
  const actionBg = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(45, 212, 191, 0.22)';
  const actionText = isDark ? '#FFFFFF' : '#0F766E';

  const isPermissionDenied =
    permissionState === 'denied' || permissionState === 'denied_forever';

  // 1. Permission denied & no cached snapshot yet
  if (isPermissionDenied && !data) {
    return (
      <View style={styles.container}>
        <View style={styles.addressRow}>
          <Ionicons name="location-outline" size={16} color={secondaryText} />
          <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.addressText, { color: secondaryText }]}>
            Chưa cấp quyền vị trí
          </Text>
        </View>
        <View style={styles.statusBody}>
          <Text style={[styles.statusHint, { color: mutedText }]}>
            Cấp quyền vị trí để AgriDrone tự động cập nhật địa chỉ và thời tiết bay tại ruộng.
          </Text>
          <View style={styles.actionRow}>
            <Pressable
              onPress={permissionState === 'denied_forever' ? onOpenSettings : onRetry}
              style={({ pressed }) => [
                styles.actionPill,
                { backgroundColor: actionBg, opacity: pressed ? 0.75 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                permissionState === 'denied_forever' ? 'Mở Cài đặt' : 'Cấp quyền vị trí'
              }
            >
              <Text style={[styles.actionPillText, { color: actionText }]}>
                {permissionState === 'denied_forever' ? 'Mở Cài đặt' : 'Cấp quyền'}
              </Text>
            </Pressable>
            {permissionState === 'denied_forever' ? (
              <Pressable
                onPress={onRetry}
                style={({ pressed }) => [
                  styles.secondaryPill,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Thử lại"
              >
                <Text style={[styles.secondaryPillText, { color: secondaryText }]}>Thử lại</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  // 2. Initial loading without cache
  if (isLoading && !data) {
    return (
      <View style={styles.container}>
        <View style={styles.addressRow}>
          <Ionicons name="location-outline" size={16} color={secondaryText} />
          <Text style={[styles.addressText, { color: secondaryText }]}>
            Đang định vị vị trí của bạn...
          </Text>
        </View>
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={isDark ? '#FFFFFF' : '#0F766E'} />
          <Text style={[styles.loadingText, { color: mutedText }]}>
            Đang tải dữ liệu thời tiết...
          </Text>
        </View>
      </View>
    );
  }

  // 3. Error & no cache
  if (error && !data) {
    return (
      <View style={styles.container}>
        <View style={styles.addressRow}>
          <Ionicons name="cloud-offline-outline" size={16} color={secondaryText} />
          <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.addressText, { color: secondaryText }]}>
            Không thể tải thời tiết
          </Text>
        </View>
        <View style={styles.statusBody}>
          <Text style={[styles.statusHint, { color: mutedText }]}>{error}</Text>
          <View style={styles.actionRow}>
            <Pressable
              onPress={onRetry}
              style={({ pressed }) => [
                styles.actionPill,
                { backgroundColor: actionBg, opacity: pressed ? 0.75 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Thử lại"
            >
              <Text style={[styles.actionPillText, { color: actionText }]}>Thử lại</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (!data) {
    return null;
  }

  const { location, current } = data;
  const isRaining = isCurrentlyRaining(current.precipitationMm, current.weatherCode);
  const windDeg = Number.isFinite(current.windDirectionDeg) ? current.windDirectionDeg : 0;

  return (
    <View style={styles.container}>
      {/* Row 1: Pin + Address */}
      <View style={styles.addressRow}>
        <Ionicons name="location" size={15} color={secondaryText} />
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.addressText, { color: secondaryText }]}
        >
          {location.formattedAddress}
        </Text>
      </View>

      {/* Row 2: Large temperature on left + Dynamic SVG Weather icon on right */}
      <View style={styles.heroRow}>
        <View style={styles.tempWrap}>
          <Text style={[styles.tempValue, { color: primaryText }]}>
            {Math.round(current.temperatureC)}
          </Text>
          <Text style={[styles.tempUnit, { color: primaryText }]}>°C</Text>
        </View>

        <View style={styles.iconWrap}>
          <WeatherStatusIcon isRaining={isRaining} size={64} />
        </View>
      </View>

      {/* Row 3: Precipitation | rotated wind arrow + wind speed + optional chevron */}
      <View style={styles.metaRow}>
        <Text style={[styles.metaText, { color: secondaryText }]}>
          {formatPrecipitation(current.precipitationMm)}
        </Text>
        <View style={[styles.metaDivider, { backgroundColor: dividerColor }]} />
        <View style={styles.windWrap}>
          <Ionicons
            name="arrow-down"
            size={14}
            color={secondaryText}
            style={{ transform: [{ rotate: `${windDeg}deg` }] }}
          />
          <Text style={[styles.metaText, { color: secondaryText }]}>
            {formatWindSpeed(current.windSpeedMs)}
          </Text>
        </View>
        {showChevron ? (
          <Ionicons name="chevron-forward" size={16} color={mutedText} style={styles.chevron} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  addressText: {
    ...Typography.address,
    flex: 1,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  tempWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  tempValue: {
    ...Typography.temperatureHero,
    letterSpacing: -1,
    includeFontPadding: false,
  },
  tempUnit: {
    ...Typography.temperatureUnit,
    marginTop: 6,
    marginLeft: 2,
    includeFontPadding: false,
  },
  iconWrap: {
    paddingRight: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  metaText: {
    ...Typography.weatherMeta,
  },
  metaDivider: {
    width: 1,
    height: 13,
    marginHorizontal: 10,
  },
  windWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chevron: {
    marginLeft: 6,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 22,
  },
  loadingText: {
    fontSize: 14,
  },
  statusBody: {
    marginTop: 10,
    gap: 10,
  },
  statusHint: {
    fontSize: 13,
    lineHeight: 19,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    minHeight: 36,
    justifyContent: 'center',
  },
  actionPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryPill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  secondaryPillText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
