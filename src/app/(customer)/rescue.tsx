import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { PILOT_LOCATION, SERVICES } from '../../constants/data';
import { AuthPalettes } from '../../constants/theme';
import { getCurrentPosition, reverseGeocode } from '../../domain/geo';

const DEFAULT_RESCUE_ADDRESS = 'Cổng KTX khu B, Làng Đại học, TP. Thủ Đức';

export default function RescueRoute() {
  useEffect(() => {
    let cancelled = false;

    const openRequest = async () => {
      try {
        // Luôn lấy lại tọa độ khi bấm cứu hộ, thay vì dùng tọa độ mẫu cố định.
        const coords = await getCurrentPosition();
        const resolvedAddress = await reverseGeocode(coords.lat, coords.lng);
        if (cancelled) return;
        router.replace({
          pathname: '/(customer)/confirm',
          params: {
            serviceId: SERVICES[0].id,
            address: resolvedAddress ?? DEFAULT_RESCUE_ADDRESS,
            lat: String(coords.lat),
            lng: String(coords.lng),
            gpsAccuracy: String(coords.accuracy),
          },
        });
      } catch {
        // Nếu simulator chưa có GPS hoặc người dùng từ chối quyền, vẫn mở form
        // với vị trí mẫu để luồng cứu hộ không bị kẹt ở màn hình loading.
        if (cancelled) return;
        router.replace({
          pathname: '/(customer)/confirm',
          params: {
            serviceId: SERVICES[0].id,
            address: DEFAULT_RESCUE_ADDRESS,
            lat: String(PILOT_LOCATION.lat),
            lng: String(PILOT_LOCATION.lng),
            gpsAccuracy: '0',
          },
        });
      }
    };

    void openRequest();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color={AuthPalettes.customer.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' },
});
