import { Roboto_400Regular, Roboto_700Bold } from '@expo-google-fonts/roboto';
import {
  RobotoCondensed_400Regular,
  RobotoCondensed_700Bold,
} from '@expo-google-fonts/roboto-condensed';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { agriDroneTheme } from '../constants/theme';
import { AuthProvider } from '../features/auth/AuthProvider';
import { WeatherLocationProvider } from '../features/weather/useWeatherLocation';
import { ConfirmProvider, ToastProvider } from '../ui/feedback';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Roboto_400Regular,
    Roboto_700Bold,
    RobotoCondensed_400Regular,
    RobotoCondensed_700Bold,
  });

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  );

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <PaperProvider theme={agriDroneTheme}>
            <ConfirmProvider>
              <ToastProvider>
                <AuthProvider>
                  <WeatherLocationProvider>
                    <Stack screenOptions={{ headerShown: false }}>
                      <Stack.Screen name="index" />
                      <Stack.Screen name="(auth)" />
                      <Stack.Screen name="(tabs)" />
                      <Stack.Screen name="weather" />
                      <Stack.Screen name="profile-edit" />
                      <Stack.Screen name="kyc" />
                      <Stack.Screen name="wallet" />
                      <Stack.Screen name="notifications" />
                      <Stack.Screen name="partner/flight-profile" />
                      <Stack.Screen name="partner/drone-list" />
                      <Stack.Screen name="partner/drone-form" />
                      <Stack.Screen name="garden/garden-form" />
                      <Stack.Screen name="orders/create" />
                      <Stack.Screen name="orders/[id]" />
                    </Stack>
                    <StatusBar style="auto" />
                  </WeatherLocationProvider>
                </AuthProvider>
              </ToastProvider>
            </ConfirmProvider>
          </PaperProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
