/**
 * Entry point — redirect dua vao trang thai dang nhap.
 * Thay the logic "if (!authed)" trong App.tsx web.
 */
import { Redirect } from 'expo-router';
import { View, ActivityIndicator, Image, StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { isAdminAccount, useAuth } from '../stores/AuthContext';

export default function Index() {
  const { authed, restoring, role, user } = useAuth();

  useEffect(() => {
    if (!restoring) {
      SplashScreen.hideAsync();
    }
  }, [restoring]);

  // Dang restore session tu SecureStore -> hien spinner (thay the div "restoring" web)
  if (restoring) {
    return (
      <View style={styles.center}>
        <Image source={require('../../assets/images/fixgo-app-icon.png')} style={styles.logo} resizeMode="contain" />
        <ActivityIndicator size="large" color="#1565C0" />
      </View>
    );
  }

  if (!authed) {
    return <Redirect href="/(auth)/phone" />;
  }

  if (isAdminAccount(user)) {
    return <Redirect href="/(mechanic)/admin-kyc" />;
  }

  if (role === 'mechanic') {
    return <Redirect href="/(mechanic)/dashboard" />;
  }

  return <Redirect href="/(customer)" />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    gap: 24,
  },
  logo: { width: 120, height: 120, borderRadius: 28 },
});
