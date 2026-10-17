import { Stack } from 'expo-router';

export default function MechanicLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="navigation" />
      <Stack.Screen name="quote-create" />
      <Stack.Screen name="income" />
      <Stack.Screen name="reviews" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="register" />
      <Stack.Screen name="documents" />
      <Stack.Screen name="shop" />
      <Stack.Screen name="admin-kyc" />
    </Stack>
  );
}
