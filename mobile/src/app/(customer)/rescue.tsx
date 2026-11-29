import { useCallback, useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { PILOT_LOCATION } from '../../constants/data';
import { useCatalog } from '../../stores/CatalogContext';
import { useAuth } from '../../stores/AuthContext';
import { AuthPalettes } from '../../constants/theme';
import { getCurrentPosition, reverseGeocode } from '../../domain/geo';
import { customerRouteFor } from '../../domain/order-route';
import { isTerminal } from '../../domain/status';

export default function RescueRoute() {
  const { services, error, reload } = useCatalog();
  const { currentOrder, isCheckingActiveOrder, refreshCustomerOrder } = useAuth();
  const firstServiceId = services[0]?.id;

  useFocusEffect(
    useCallback(() => {
      if (currentOrder && !isTerminal(currentOrder.status)) {
        const target = customerRouteFor(currentOrder.status);
        if (target) {
          router.replace(target);
          return;
        }
      }
      if (!firstServiceId) return;
      let cancelled = false;

      const openRequest = async () => {
        if (isCheckingActiveOrder) {
          const synced = await refreshCustomerOrder();
          if (cancelled) return;
          if (synced && !isTerminal(synced.status)) {
            const target = customerRouteFor(synced.status);
            if (target) {
              router.replace(target);
              return;
            }
          }
        }
        try {
          // Luôn lấy lại tọa độ khi bấm cứu hộ, thay vì dùng tọa độ cũ.
          const coords = await getCurrentPosition();
          const resolvedAddress = await reverseGeocode(coords.lat, coords.lng);
          if (cancelled) return;
          router.replace({
            pathname: '/(customer)/confirm',
            params: {
              serviceId: firstServiceId,
              address: resolvedAddress ?? '',
              lat: String(coords.lat),
              lng: String(coords.lng),
              gpsAccuracy: String(coords.accuracy),
            },
          });
        } catch {
          // Chưa có GPS (từ chối quyền / máy ảo): vẫn mở form với vị trí khu vực thí điểm
          // và để khách tự nhập địa chỉ, để luồng cứu hộ không bị kẹt ở màn hình loading.
          if (cancelled) return;
          router.replace({
            pathname: '/(customer)/confirm',
            params: {
              serviceId: firstServiceId,
              address: '',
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
    }, [firstServiceId, currentOrder, isCheckingActiveOrder, refreshCustomerOrder])
  );

  // Chưa tải được danh mục dịch vụ: cho khách thử lại thay vì quay vòng mãi.
  useEffect(() => {
    if (error && !firstServiceId) {
      const t = setTimeout(reload, 3000);
      return () => clearTimeout(t);
    }
  }, [error, firstServiceId, reload]);

  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color={AuthPalettes.customer.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' },
});
