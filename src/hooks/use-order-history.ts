import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { listOrderHistory, type OrderHistoryItem } from '../api/orders';

type FilterStatus = 'COMPLETED' | 'CANCELLED' | undefined;

/** Ignore late pages after changing filters or leaving the tab. Only one load-more request runs at a time. */
export function useOrderHistory(status: FilterStatus) {
  const [result, setResult] = useState<{ status: FilterStatus; items: OrderHistoryItem[] | null }>({ status, items: null });
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const generation = useRef(0);
  const busy = useRef(false);
  const nextPage = useRef(0);
  const more = useRef(false);

  const load = useCallback(async (page: number, replace: boolean) => {
    if (!replace && (busy.current || !more.current)) return;
    const requestGeneration = replace ? ++generation.current : generation.current;
    busy.current = true;
    setError(null);
    if (replace) {
      more.current = false;
      setHasNext(false);
      setRefreshing(true);
      setLoadingMore(false);
    } else {
      setLoadingMore(true);
    }
    try {
      const response = await listOrderHistory(page, status);
      if (requestGeneration !== generation.current) return;
      setResult((previous) => {
        const items = replace || previous.status !== status ? response.items
          : [...new Map([...(previous.items ?? []), ...response.items].map((item) => [item.id, item])).values()];
        return { status, items };
      });
      nextPage.current = response.page + 1;
      more.current = response.hasNext;
      setHasNext(response.hasNext);
    } catch (failure) {
      if (requestGeneration === generation.current) {
        setError(failure instanceof Error ? failure.message : 'Không tải được lịch sử.');
      }
    } finally {
      if (requestGeneration === generation.current) {
        busy.current = false;
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [status]);

  const refresh = useCallback(() => { void load(0, true); }, [load]);
  const loadMore = useCallback(() => { void load(nextPage.current, false); }, [load]);

  useFocusEffect(useCallback(() => {
    refresh();
    return () => { generation.current += 1; busy.current = false; };
  }, [refresh]));

  return { items: result.status === status ? result.items : null, error, refreshing, loadingMore, hasNext, refresh, loadMore };
}
