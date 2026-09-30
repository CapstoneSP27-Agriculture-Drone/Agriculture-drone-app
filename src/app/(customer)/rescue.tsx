import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { PILOT_LOCATION, SERVICES } from '../../constants/data';
import { AuthPalettes } from '../../constants/theme';

const DEFAULT_RESCUE_ADDRESS = 'Cổng KTX khu B, Làng Đại học, TP. Thủ Đức';

export default function RescueRoute() {
  useEffect(() => {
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
