import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { useAuth } from '../stores/AuthContext';

/**
 * Làm mới hồ sơ + lời mời + đơn đang làm của đối tác khi màn hình đang được xem (và app đang mở),
 * tương đương vòng poll của dashboard web.
 */
export function usePartnerPolling(intervalMs = 3000) {
  const { refreshPartner } = useAuth();
  useFocusEffect(
    useCallback(() => {
      void refreshPartner();
      const id = setInterval(() => {
        if (AppState.currentState === 'active') void refreshPartner();
      }, intervalMs);
      return () => clearInterval(id);
    }, [refreshPartner, intervalMs]),
  );
}
