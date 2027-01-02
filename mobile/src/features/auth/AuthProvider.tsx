import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSegments } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { toast } from '../../ui/feedback';

import { fetchMyUser } from '../../api/user';
import {
  registerPushTokenBestEffort,
  resetRegisteredPushTokenCache,
} from '../notifications/pushTokenService';
import { supabase } from '../../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  /** Pass a role to land on the sign-up tab with that role selected instead of the login tab. */
  signOut: (signUpRole?: 'PARTNER') => Promise<void>;
}

const LOGIN_ROUTE = '/(auth)/login';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const queryClient = useQueryClient();

  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Both signOut and the guard below redirect after a sign-out, so they must share the destination
  const signUpRoleRef = useRef<'PARTNER' | undefined>(undefined);

  const goToLogin = useCallback(() => {
    const role = signUpRoleRef.current;
    router.replace(
      role ? { pathname: LOGIN_ROUTE, params: { mode: 'register', role } } : LOGIN_ROUTE,
    );
  }, [router]);

  useEffect(() => {
    let active = true;

    const initSession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (active) {
          setSession(data.session ?? null);
        }
      } catch {
        if (active) {
          setSession(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      if (!nextSession) {
        queryClient.clear();
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  // Auth Guard: keep unauthenticated users in /(auth) and redirect signed-in users into /(tabs)
  useEffect(() => {
    if (isLoading) return;

    const firstSegment = segments[0];
    const inAuthGroup = firstSegment === '(auth)';

    if (!session && !inAuthGroup) {
      goToLogin();
    } else if (session && inAuthGroup) {
      signUpRoleRef.current = undefined;
      router.replace('/(tabs)');
    }
  }, [isLoading, session, segments, router, goToLogin]);

  const signOut = useCallback(async (signUpRole?: 'PARTNER') => {
    signUpRoleRef.current = signUpRole;
    try {
      await supabase.auth.signOut();
    } finally {
      resetRegisteredPushTokenCache();
      setSession(null);
      queryClient.clear();
      goToLogin();
    }
  }, [queryClient, goToLogin]);

  // Story #2: Mobile App chỉ dành cho Khách hàng (FARMER) và Đối tác (PARTNER / PILOT); chặn tài khoản Quản lý (ADMIN)
  useEffect(() => {
    if (!session?.access_token) return;
    let cancelled = false;

    void fetchMyUser()
      .then((me) => {
        if (cancelled) return;
        if (me.role === 'ADMIN') {
          toast.show({
            type: 'error',
            title: 'Tài khoản dành cho cổng Quản trị Web',
            message: 'Ứng dụng di động chỉ hỗ trợ Nông dân và Đối tác bay.',
            durationMs: 4500,
          });
          void signOut();
          return;
        }
        queryClient.setQueryData(['user-me'], me);
        void registerPushTokenBestEffort();
      })
      .catch(() => {
        // Bỏ qua nếu máy chủ tạm thời chưa phản hồi
      });

    return () => {
      cancelled = true;
    };
  }, [session?.access_token, queryClient, signOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isLoading,
      signOut,
    }),
    [session, isLoading, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
