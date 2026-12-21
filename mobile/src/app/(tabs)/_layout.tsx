import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { AgriColors } from '../../constants/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: AgriColors.primary,
        tabBarInactiveTintColor: AgriColors.textSecondary,
        headerStyle: { backgroundColor: AgriColors.surface },
        headerTintColor: AgriColors.text,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Trang chủ',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={typeof color === 'string' ? color : AgriColors.textSecondary} />
          ),
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Lịch bay',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="calendar-outline" size={size} color={typeof color === 'string' ? color : AgriColors.textSecondary} />
          ),
        }}
      />
      <Tabs.Screen
        name="drones"
        options={{
          title: 'Drone',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="airplane-outline" size={size} color={typeof color === 'string' ? color : AgriColors.textSecondary} />
          ),
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: 'Bản đồ',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="map-outline" size={size} color={typeof color === 'string' ? color : AgriColors.textSecondary} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Tài khoản',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={typeof color === 'string' ? color : AgriColors.textSecondary} />
          ),
        }}
      />
    </Tabs>
  );
}
