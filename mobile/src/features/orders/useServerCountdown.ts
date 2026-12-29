import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { getEstimatedServerNowMs } from '../../api/client';
import { formatCountdownMs } from './orderHelpers';

interface UseServerCountdownOptions {
  /** Stable identifier (e.g. orderId) used to guarantee `onExpired` fires at most once per order deadline. */
  keyId?: string;
  expiresAt?: string | null;
  active?: boolean;
  onExpired?: () => void;
}

export interface ServerCountdownState {
  remainingMs: number;
  expired: boolean;
  formatted: string;
}

/** Module-level guard so FlatList item remounts never re-trigger expiry refetches in a loop. */
const firedExpirationKeys = new Set<string>();

function computeRemainingMs(expiresAt?: string | null): number {
  if (!expiresAt) return 0;
  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) return 0;
  return Math.max(0, targetMs - getEstimatedServerNowMs());
}

/**
 * Countdown anchored to the backend server clock offset (`Date` header) and
 * re-synchronized whenever the app returns from background.
 * Stops ticking once expired and calls `onExpired` at most once per `(keyId, expiresAt)`.
 */
export function useServerCountdown({
  keyId,
  expiresAt,
  active = true,
  onExpired,
}: UseServerCountdownOptions): ServerCountdownState {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    active && expiresAt ? computeRemainingMs(expiresAt) : 0,
  );
  const onExpiredRef = useRef(onExpired);

  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    if (!active || !expiresAt) {
      setRemainingMs(0);
      return;
    }

    const dedupeKey = `${keyId ?? ''}:${expiresAt}`;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stopTimer = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };

    const sync = () => {
      const next = computeRemainingMs(expiresAt);
      setRemainingMs(next);
      if (next === 0) {
        stopTimer();
        if (!firedExpirationKeys.has(dedupeKey)) {
          firedExpirationKeys.add(dedupeKey);
          onExpiredRef.current?.();
        }
      }
    };

    sync();
    if (computeRemainingMs(expiresAt) > 0) {
      timer = setInterval(sync, 1000);
    }

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        sync();
      }
    });

    return () => {
      stopTimer();
      sub.remove();
    };
  }, [active, expiresAt, keyId]);

  const expired = Boolean(active && expiresAt && remainingMs <= 0);
  return {
    remainingMs,
    expired,
    formatted: formatCountdownMs(remainingMs),
  };
}
