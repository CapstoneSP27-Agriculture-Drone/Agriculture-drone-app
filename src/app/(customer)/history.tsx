import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { formatVND } from '../../domain/money';
import { ORDER_STATUS_LABEL, isTerminal } from '../../domain/status';
import { customerRouteFor } from '../../domain/order-route';
import { Order, listMyOrders } from '../../api/orders';
import { useAuth } from '../../stores/AuthContext';
import { EmptyState, Skeleton } from '../../ui/states';

const customer = AuthPalettes.customer;

const STATUS_COLOR: Record<string, string> = {
  COMPLETED: '#198754', CANCELLED: '#D92D20', NO_PARTNER_FOUND: '#D92D20', default: customer.accent,
};

const safeFormatDate = (val?: unknown): string => {
  if (!val) return '--/--/----';
  try {
    if (Array.isArray(val) && val.length >= 3) {
      const [y, m, d] = val;
      return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    }
    if (typeof val === 'string' || typeof val === 'number') {
      const d = new Date(val);
      if (isNaN(d.getTime())) return '--/--/----';
      return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    return '--/--/----';
  } catch {
    return '--/--/----';
  }
};

const amountOf = (o?: Order | null): number => {
  if (!o) return 0;
  const amt = o.quote && o.quote.status === 'APPROVED' ? o.quote.totalAmount : o.payment ? o.payment.amount : o.callOutFee;
  return typeof amt === 'number' && !isNaN(amt) ? amt : 0;
};

export default function HistoryScreen() {
  const layout = useResponsiveLayout();
  const { setCurrentOrder } = useAuth();
  const [filter, setFilter] = useState<'ALL' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [all, setAll] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    listMyOrders()
      .then((raw) => {
        const list: Order[] = Array.isArray(raw)
          ? raw
          : Array.isArray((raw as unknown as { content?: Order[] })?.content)
            ? (raw as unknown as { content: Order[] }).content
            : Array.isArray((raw as unknown as { data?: Order[] })?.data)
              ? (raw as unknown as { data: Order[] }).data
              : [];
        setAll(list);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Không tải được lịch sử.'));
  }, []);
  useFocusEffect(load);

  const list = Array.isArray(all) ? all : [];
  const orders = list.filter((order) => order && (filter === 'ALL' || order.status === filter));

  const openOrder = (order: Order) => {
    if (!isTerminal(order.status)) {
      setCurrentOrder(order);
      const target = customerRouteFor(order.status);
      if (target) router.push(target);
      return;
    }
    router.push({ pathname: '/(customer)/order-detail', params: { id: order.id } });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={orders}
        keyExtractor={(order) => order.id}
        contentContainerStyle={[styles.list, layout.paddedContentStyle]}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View>
                <Text style={styles.headerTitle}>Lịch sử cứu hộ</Text>
              </View>
            </View>
            <View style={styles.filterRow}>
              {(['ALL', 'COMPLETED', 'CANCELLED'] as const).map((value) => (
                <TouchableOpacity key={value} style={[styles.filterChip, filter === value && styles.filterChipOn]} onPress={() => setFilter(value)}>
                  <Text style={[styles.filterText, filter === value && styles.filterTextOn]}>
                    {value === 'ALL' ? 'Tất cả' : value === 'COMPLETED' ? 'Hoàn tất' : 'Đã hủy'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        }
        ListEmptyComponent={
          all === null && !error ? (
            <View style={{ gap: 10, paddingTop: 4 }}>
              {[0, 1, 2].map((i) => <Skeleton key={i} height={104} radius={18} />)}
            </View>
          ) : error ? (
            <TouchableOpacity style={styles.emptyBox} onPress={load}>
              <Text style={styles.emptyText}>{error}</Text>
              <Text style={styles.emptySub}>Chạm để thử lại</Text>
            </TouchableOpacity>
          ) : (
            <EmptyState
              icon="time-outline"
              title="Chưa có đơn trong bộ lọc này"
              message="Đặt cứu hộ ở trang chủ khi bạn cần hỗ trợ."
              actionLabel="Đặt cứu hộ"
              onAction={() => router.replace('/(customer)')}
              accent={customer.accent}
            />
          )
        }
        renderItem={({ item }) => {
          if (!item) return null;
          const status = item.status ?? 'CANCELLED';
          const color = STATUS_COLOR[status] ?? STATUS_COLOR.default;
          const date = safeFormatDate(item.createdAt);
          const total = amountOf(item);
          return (
            <TouchableOpacity style={styles.card} onPress={() => openOrder(item)}>
              <View style={styles.cardTop}>
                <View style={styles.serviceIcon}><Ionicons name="construct-outline" size={20} color={customer.accent} /></View>
                <View style={styles.cardCopy}>
                  <Text style={styles.serviceName}>{item.serviceName ?? 'Dịch vụ'}</Text>
                  <Text style={styles.code}>{item.orderCode ?? '---'}</Text>
                </View>
                <View style={[styles.statusChip, { backgroundColor: `${color}18` }]}>
                  <Text style={[styles.statusText, { color }]}>{ORDER_STATUS_LABEL[status] ?? status}</Text>
                </View>
              </View>
              <View style={styles.addressRow}>
                <Ionicons name="location-outline" size={15} color="#5F6B7A" />
                <Text style={styles.address} numberOfLines={1}>{item.addressText}</Text>
              </View>
              <View style={[styles.cardBottom, layout.isCompact && { flexWrap: 'wrap' }]}>
                <Text style={styles.partnerName}>{item.partner?.fullName ? `Thợ: ${item.partner.fullName}` : 'Không có thợ nhận đơn'}</Text>
                <View style={styles.amountBox}>
                  {total > 0 && <Text style={styles.amount}>{formatVND(total)}</Text>}
                  <Text style={styles.date}>{date}</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 },
  headerTitle: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 2 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#EAECF0' },
  filterChipOn: { backgroundColor: customer.accent, borderColor: customer.accent },
  filterText: { color: '#667085', fontSize: 12, fontWeight: '700' },
  filterTextOn: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, gap: 11, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 7, elevation: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  serviceIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  cardCopy: { flex: 1, minWidth: 0, gap: 2 },
  serviceName: { color: '#172033', fontSize: 14, fontWeight: '800' },
  code: { color: '#5F6B7A', fontSize: 12, fontWeight: '700' },
  statusChip: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  statusText: { fontSize: 12, fontWeight: '900' },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  address: { flex: 1, color: '#667085', fontSize: 12 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  partnerName: { flexGrow: 1, flexShrink: 1, flexBasis: '50%', color: '#344054', fontSize: 12, fontWeight: '600' },
  ratingRow: { flexDirection: 'row', gap: 1 },
  amountBox: { alignItems: 'flex-end' },
  amount: { color: customer.accent, fontSize: 14, fontWeight: '900' },
  date: { color: '#5F6B7A', fontSize: 12, marginTop: 2 },
  emptyBox: { alignItems: 'center', paddingVertical: 68, gap: 8 },
  emptyIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: '#344054', fontSize: 15, fontWeight: '800', marginTop: 4 },
  emptySub: { color: '#5F6B7A', fontSize: 12 },
});
