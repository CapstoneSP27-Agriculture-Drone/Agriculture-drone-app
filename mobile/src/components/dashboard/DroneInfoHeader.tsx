import { StyleSheet, Text, View } from 'react-native';

import { UI } from '../../ui/tokens';

export type DroneConnectionStatus = 'active' | 'offline';

export interface DroneInfoHeaderProps {
  droneName?: string;
  droneModel?: string;
  droneId?: string;
  connectionStatus?: DroneConnectionStatus;
  deviceStatus?: string;
}

export function DroneInfoHeader({
  droneName = 'Chưa chọn máy bay',
  droneModel = 'Chưa có số đăng ký',
  droneId = 'Sê-ri: —',
  connectionStatus = 'active',
  deviceStatus = 'Chưa khai báo thiết bị',
}: DroneInfoHeaderProps) {
  const isActive = connectionStatus === 'active';

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Text style={styles.droneName} numberOfLines={1} ellipsizeMode="tail">
          {droneName}
        </Text>

        <View style={[styles.statusBadge, isActive ? styles.statusBadgeActive : styles.statusBadgeOffline]}>
          <View style={[styles.statusDot, isActive ? styles.statusDotActive : styles.statusDotOffline]} />
          <Text
            style={[styles.statusText, isActive ? styles.statusTextActive : styles.statusTextOffline]}
            numberOfLines={1}
          >
            {isActive ? 'Hoạt động' : 'Ngoại tuyến'}
          </Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.metaText} numberOfLines={1} ellipsizeMode="tail">
          {droneModel}
        </Text>
        <Text style={styles.metaSeparator}>•</Text>
        <Text style={styles.metaText} numberOfLines={1} ellipsizeMode="tail">
          {droneId}
        </Text>
      </View>

      <View style={styles.deviceStatusRow}>
        <View style={styles.deviceStatusPill}>
          <Text style={styles.deviceStatusText} numberOfLines={1} ellipsizeMode="tail">
            {deviceStatus}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingVertical: 4,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  droneName: {
    flex: 1,
    minWidth: 0,
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#111827',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: UI.radius.pill,
    borderWidth: 1,
  },
  statusBadgeActive: {
    backgroundColor: UI.color.primarySoft,
    borderColor: UI.color.accent,
  },
  statusBadgeOffline: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  statusDotActive: {
    backgroundColor: UI.color.accent,
  },
  statusDotOffline: {
    backgroundColor: '#9CA3AF',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusTextActive: {
    color: UI.color.primary,
  },
  statusTextOffline: {
    color: '#4B5563',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaText: {
    fontSize: 13,
    fontWeight: '500',
    color: UI.color.textMuted,
    flexShrink: 1,
  },
  metaSeparator: {
    fontSize: 13,
    color: '#9CA3AF',
  },
  deviceStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  deviceStatusPill: {
    backgroundColor: UI.color.primarySoft,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  deviceStatusText: {
    fontSize: 12,
    fontWeight: '600',
    color: UI.color.primary,
  },
});
