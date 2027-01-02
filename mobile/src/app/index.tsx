import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { fetchMyUser } from '../api/user';
import { AgriColors } from '../constants/theme';
import { useAuth } from '../features/auth/AuthProvider';

export default function Index() {
  const { session, isLoading } = useAuth();

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    enabled: Boolean(session),
    retry: false,
  });

  if (isLoading || (session && meQuery.isPending)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={AgriColors.primary} />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/(auth)/login" />;
  }

  const me = meQuery.data;
  if (
    me &&
    me.role !== 'ADMIN' &&
    (me.kycStatus === 'UNSUBMITTED' || me.kycStatus === 'RETRY_REQUIRED')
  ) {
    return <Redirect href={'/kyc?onboarding=1' as never} />;
  }

  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1B3B2B',
  },
});
