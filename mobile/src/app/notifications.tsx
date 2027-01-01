import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../api/notifications';
import { AgriColors } from '../constants/theme';
import { UI } from '../ui/tokens';

export default function NotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const notifQuery = useQuery({
    queryKey: ['my-notifications'],
    queryFn: fetchMyNotifications,
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-notifications'] });
    },
  });

  const handleOpenItem = (item: NotificationItem) => {
    if (!item.readAt) {
      markOneMutation.mutate(item.id);
    }
    if (item.refType === 'SERVICE_ORDER' && item.refId) {
      router.push(`/orders/${item.refId}` as never);
    }
  };

  const items = notifQuery.data?.items ?? [];
  const unreadCount = notifQuery.data?.unreadCount ?? 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={UI.color.text} />
        </Pressable>
        <Text style={styles.topBarTitle}>Thông báo</Text>
        {unreadCount > 0 ? (
          <Pressable
            disabled={markAllMutation.isPending}
            onPress={() => markAllMutation.mutate()}
            style={styles.readAllBtn}
          >
            <Text style={styles.readAllText}>Đọc hết</Text>
          </Pressable>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      {notifQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={AgriColors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={notifQuery.isRefetching}
              onRefresh={() => void notifQuery.refetch()}
              tintColor={AgriColors.primary}
            />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="notifications-off-outline" size={38} color="#9CA3AF" />
              <Text style={styles.emptyText}>Chưa có thông báo nào.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const unread = !item.readAt;
            return (
              <Pressable
                onPress={() => handleOpenItem(item)}
                style={[styles.card, unread && styles.cardUnread]}
              >
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  {unread ? <View style={styles.unreadDot} /> : null}
                </View>
                {item.body ? <Text style={styles.cardBody}>{item.body}</Text> : null}
                <Text style={styles.cardTime}>
                  {new Date(item.createdAt).toLocaleString('vi-VN')}
                </Text>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  readAllBtn: {
    minWidth: 64,
    alignItems: 'flex-end',
    paddingVertical: 6,
  },
  readAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    padding: 14,
    gap: 10,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    gap: 10,
  },
  emptyText: {
    fontSize: 14,
    color: '#6B7280',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 6,
  },
  cardUnread: {
    backgroundColor: '#F0FDFA',
    borderColor: '#5EEAD4',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: AgriColors.primary,
    marginTop: 4,
  },
  cardBody: {
    fontSize: 13,
    color: '#374151',
    lineHeight: 19,
  },
  cardTime: {
    fontSize: 11,
    color: '#6B7280',
  },
});
