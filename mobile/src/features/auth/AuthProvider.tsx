import type {Session, User} from '@supabase/supabase-js';
import {useQueryClient} from '@tanstack/react-query';
import {useRouter, useSegments} from 'expo-router';
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from 'react';

import {supabase} from '../../lib/supabase';

interface AuthContextValue {
    session: Session | null;
    user: User | null;
    isLoading: boolean;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({children}: { children: ReactNode }) {
    const router = useRouter();
    const segments = useSegments();
    const queryClient = useQueryClient();

    const [session, setSession] = useState<Session | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let active = true;

        const initSession = async () => {
            try {
                const {data} = await supabase.auth.getSession();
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
