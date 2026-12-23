import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { supabase } from '../../lib/supabase';

export function useAuthSession() {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let mounted = true;

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) {
          setSession(data.session ?? null);
          setInitializing(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setInitializing(false);
        }
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) {
        setSession(nextSession);
      }
      void queryClient.invalidateQueries({ queryKey: ['user-me'] });
      void queryClient.invalidateQueries({ queryKey: ['partner-me'] });
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.removeQueries({ queryKey: ['user-me'] });
    queryClient.removeQueries({ queryKey: ['partner-me'] });
  };

  return {
    session,
    isAuthenticated: Boolean(session?.access_token),
    initializing,
    signOut,
  };
}
