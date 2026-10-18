/**
 * Root Layout — boc AuthProvider, xu ly splash screen, va Guard dieu huong.
 * Thay the App.tsx cua web.
 */
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { LogBox } from 'react-native';
LogBox.ignoreLogs(["Response.blob() is using React Native's Blob"]);
import { AuthProvider } from '../stores/AuthContext';
import { CatalogProvider } from '../stores/CatalogContext';

// Giu splash screen den khi AuthProvider da restore xong session
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <CatalogProvider>
          <AuthProvider>
            <RootNavigator />
            <Toast />
            <StatusBar style="auto" />
          </AuthProvider>
        </CatalogProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(customer)" />
      <Stack.Screen name="(mechanic)" />
    </Stack>
  );
}
