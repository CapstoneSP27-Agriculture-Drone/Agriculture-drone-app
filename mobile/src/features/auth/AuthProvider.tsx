import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSegments } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import Toast from 'react-native-toast-message';

import { fetchMyUser } from '../../api/user';
import { supabase } from '../../lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const queryClient = useQueryClient();

  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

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
      router.replace('/(auth)/login');
    } else if (session && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isLoading, session, segments, router]);

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } finally {
      setSession(null);
      queryClient.clear();
      router.replace('/(auth)/login');
    }
  }, [queryClient, router]);

  // Story #2: Mobile App chỉ dành cho Khách hàng (FARMER) và Đối tác (PARTNER / PILOT); chặn tài khoản Quản lý (ADMIN)
  useEffect(() => {
    if (!session?.access_token) return;
    let cancelled = false;

    void fetchMyUser()
      .then((me) => {
        if (cancelled) return;
        if (me.role === 'ADMIN') {
          Toast.show({
            type: 'error',
            text1: 'Tài khoản dành cho cổng Quản trị Web',
            text2: 'Ứng dụng di động chỉ hỗ trợ đăng nhập cho Nông dân và Đối tác bay.',
            visibilityTime: 5000,
          });
          void signOut();
          return;
        }
        queryClient.setQueryData(['user-me'], me);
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
