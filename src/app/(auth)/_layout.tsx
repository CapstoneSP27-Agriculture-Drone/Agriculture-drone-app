import { Stack } from 'expo-router';

import { Platform } from 'react-native';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen
        name="phone"
        options={{
          // Android's native fade duration is fixed, so PhoneScreen handles it there.
          animation: Platform.OS === 'android' ? 'none' : 'fade',
          animationDuration: 650,
        }}
      />
      <Stack.Screen name="otp" />
    </Stack>
  );
}
