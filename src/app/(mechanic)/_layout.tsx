import { Stack } from 'expo-router';

export default function MechanicLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="navigation" />
      <Stack.Screen name="quote" />
      <Stack.Screen name="register" />
      <Stack.Screen name="shop" />
    </Stack>
  );
}
