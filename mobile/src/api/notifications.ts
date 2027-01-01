import { apiClient } from './client';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  refType: string | null;
  refId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  unreadCount: number;
  items: NotificationItem[];
}

export async function fetchMyNotifications(): Promise<NotificationListResponse> {
  const { data } = await apiClient.get<NotificationListResponse>('/notifications');
  return data;
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
  const { data } = await apiClient.post<NotificationItem>(`/notifications/${id}/read`);
  return data;
}

export async function markAllNotificationsRead(): Promise<{ markedRead: number }> {
  const { data } = await apiClient.post<{ markedRead: number }>('/notifications/read-all');
  return data;
}
