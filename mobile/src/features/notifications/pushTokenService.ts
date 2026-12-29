import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { updateMyPushToken } from '../../api/user';

let lastRegisteredToken: string | null = null;

function resolveProjectId(): string | undefined {
  const easProjectId = Constants.easConfig?.projectId;
  if (typeof easProjectId === 'string' && easProjectId.trim().length > 0) {
    return easProjectId.trim();
  }
  const extraProjectId = (
    Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined
  )?.eas?.projectId;
  if (typeof extraProjectId === 'string' && extraProjectId.trim().length > 0) {
    return extraProjectId.trim();
  }
  return undefined;
}

export function resetRegisteredPushTokenCache(): void {
  lastRegisteredToken = null;
}

/**
 * Best-effort Expo Push Token registration.
 * Safely no-ops on web, simulators, denied permissions, missing projectId, or network errors
 * so app startup and login are never blocked.
 */
export async function registerPushTokenBestEffort(): Promise<string | null> {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) {
      return null;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Thông báo AgriDrone',
        importance: Notifications.AndroidImportance.DEFAULT,
      }).catch(() => {});
    }

    const currentPerm = await Notifications.getPermissionsAsync();
    let finalStatus = currentPerm.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId = resolveProjectId();
    if (!projectId) {
      return null;
    }

    const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenResult.data?.trim();
    if (!token) {
      return null;
    }

    if (lastRegisteredToken === token) {
      return token;
    }

    await updateMyPushToken(token);
    lastRegisteredToken = token;
    return token;
  } catch {
    return null;
  }
}
