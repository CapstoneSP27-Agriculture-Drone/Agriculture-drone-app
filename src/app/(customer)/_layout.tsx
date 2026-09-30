/**
 * Customer Tab Layout — thay the CustomerBottomNav.tsx (web).
 * Dung expo-router Tabs thay vi custom bottom nav.
 */
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AuthPalettes } from '../../constants/theme';
import { PILOT_LOCATION, SERVICES } from '../../constants/data';

const DEFAULT_RESCUE_ADDRESS = 'Cổng KTX khu B, Làng Đại học, TP. Thủ Đức';

function openRescueRequest() {
  router.push({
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

function openSupportLine() {
  void Linking.openURL('tel:19006868');
}

export default function CustomerLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: AuthPalettes.customer.accent,
        tabBarInactiveTintColor: '#98A2B3',
        tabBarStyle: {
          backgroundColor: '#F8F9FF',
          borderTopWidth: 1,
          borderTopColor: '#E5E7EF',
          height: 72,
          paddingTop: 6,
          paddingBottom: 8,
          overflow: 'visible',
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Trang chủ',
          tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'Lịch sử',
          tabBarIcon: ({ color, size }) => <Ionicons name="time-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="rescue"
        options={{
          title: 'Cứu hộ khẩn cấp',
          tabBarButton: (props) => (
            <TouchableOpacity
              onPress={openRescueRequest}
              onLongPress={props.onLongPress ?? undefined}
              accessibilityState={props.accessibilityState}
              testID={props.testID}
              accessibilityRole="button"
              accessibilityLabel="Cứu hộ khẩn cấp"
              activeOpacity={0.88}
              style={[props.style, styles.rescueTabButton]}
            >
              <View style={styles.rescueFab}>
                <Ionicons name="medkit" size={27} color="#FFFFFF" />
              </View>
              <Text style={styles.rescueTabLabel}>Cứu hộ khẩn cấp</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <Tabs.Screen
        name="support"
        options={{
          title: 'Hỗ trợ',
          tabBarIcon: ({ color, size }) => <Ionicons name="headset-outline" size={size} color={color} />,
          tabBarButton: (props) => (
            <TouchableOpacity
              onPress={openSupportLine}
              onLongPress={props.onLongPress ?? undefined}
              accessibilityState={props.accessibilityState}
              testID={props.testID}
              accessibilityRole="button"
              accessibilityLabel="Gọi hỗ trợ Fix&Go"
              activeOpacity={0.8}
            >
              {props.children}
            </TouchableOpacity>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Hồ sơ',
          tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color} />,
        }}
      />
      {/* Man Stack an tab bar */}
      <Tabs.Screen name="confirm" options={{ href: null }} />
      <Tabs.Screen name="searching" options={{ href: null }} />
      <Tabs.Screen name="tracking" options={{ href: null }} />
      <Tabs.Screen name="quote-review" options={{ href: null }} />
      <Tabs.Screen name="completed" options={{ href: null }} />
      <Tabs.Screen name="order-detail" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  rescueTabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: -26,
    zIndex: 2,
  },
  rescueFab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#C62828',
    borderWidth: 4,
    borderColor: '#F8F9FF',
    boxShadow: '0 6px 16px rgba(198, 40, 40, 0.42)',
  },
  rescueTabLabel: {
    marginTop: 2,
    color: '#C62828',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
});
