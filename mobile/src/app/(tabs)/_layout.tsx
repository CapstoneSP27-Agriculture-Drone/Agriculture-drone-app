import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { DroneTabIcon } from '../../components/dashboard';
import { AgriColors } from '../../constants/theme';
import { Typography } from '../../constants/typography';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: AgriColors.primary,
        tabBarInactiveTintColor: AgriColors.textSecondary,
        tabBarLabelStyle: Typography.tabLabel,
        headerStyle: { backgroundColor: AgriColors.surface },
        headerTintColor: AgriColors.text,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dữ liệu',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="bar-chart-outline"
              size={size}
              color={typeof color === 'string' ? color : AgriColors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="drones"
        options={{
          title: 'Máy bay',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <DroneTabIcon
              size={size}
              color={typeof color === 'string' ? color : AgriColors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: 'Ruộng',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="map-outline"
              size={size}
              color={typeof color === 'string' ? color : AgriColors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Hợp đồng',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="document-text-outline"
              size={size}
              color={typeof color === 'string' ? color : AgriColors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Hồ sơ',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="person-outline"
              size={size}
              color={typeof color === 'string' ? color : AgriColors.textSecondary}
            />
          ),
        }}
      />
    </Tabs>
  );
}
