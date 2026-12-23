import { useAuth } from './AuthProvider';

export function useAuthSession() {
  const { session, isLoading, signOut } = useAuth();
  return {
    session,
    isAuthenticated: Boolean(session?.access_token),
    initializing: isLoading,
    signOut,
  };
}
