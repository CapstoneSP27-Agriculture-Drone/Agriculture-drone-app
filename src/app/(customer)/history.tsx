import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { AuthPalettes } from '../../constants/theme';
import { formatVND } from '../../domain/money';
import { ORDER_STATUS_LABEL } from '../../domain/status';

const customer = AuthPalettes.customer;
const DEMO_ORDERS = [
  { id: 'o1', orderCode: '#FG-8821', serviceName: 'Vá lốp lưu động', orderStatus: 'COMPLETED', addressText: '242 Cống Quỳnh, Q.1', totalAmount: 120000, completedAt: '2024-10-18T22:45:00Z', rating: 5, partnerName: 'Nguyễn Văn Tuấn' },
  { id: 'o2', orderCode: '#FG-8156', serviceName: 'Kích bình ắc quy', orderStatus: 'COMPLETED', addressText: '95 Nam Kỳ Khởi Nghĩa, Q.1', totalAmount: 90000, completedAt: '2024-10-12T14:20:00Z', rating: 4, partnerName: 'Trần Hữu Phước' },
  { id: 'o3', orderCode: '#FG-7901', serviceName: 'Cấp cứu xăng', orderStatus: 'CANCELLED', addressText: 'Ngã sáu Phù Đổng, Q.1', totalAmount: 0, completedAt: '2024-10-01T09:10:00Z', rating: null, partnerName: null },
];

const STATUS_COLOR: Record<string, string> = {
  COMPLETED: '#198754', CANCELLED: '#D92D20', IN_PROGRESS: customer.accent, default: '#667085',
};

export default function HistoryScreen() {
  const [filter, setFilter] = useState<'ALL' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const orders = DEMO_ORDERS.filter((order) => filter === 'ALL' || order.orderStatus === filter);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={orders}
        keyExtractor={(order) => order.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>FIX&GO · KHÁCH HÀNG</Text>
                <Text style={styles.headerTitle}>Lịch sử cứu hộ</Text>
                <Text style={styles.headerSub}>Theo dõi lại các lần Fix&Go đã hỗ trợ bạn</Text>
              </View>
              <TouchableOpacity onPress={() => router.push('/(customer)/profile')} style={styles.headerAction}>
                <Ionicons name="person-outline" size={20} color={customer.accent} />
              </TouchableOpacity>
            </View>
            <View style={styles.summaryCard}>
              <View style={styles.summaryIcon}><Ionicons name="shield-checkmark" size={21} color={customer.accent} /></View>
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryTitle}>Bạn đã có 8 lần cứu hộ</Text>
                <Text style={styles.summarySub}>Mọi đơn hàng và phiếu bảo hành đều được lưu tại đây.</Text>
              </View>
              <Ionicons name="chevron-forward" size={19} color="#98A2B3" />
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
          <View style={styles.emptyBox}>
            <View style={styles.emptyIcon}><Ionicons name="time-outline" size={29} color={customer.accent} /></View>
            <Text style={styles.emptyText}>Chưa có đơn trong bộ lọc này</Text>
            <Text style={styles.emptySub}>Đặt cứu hộ ở trang chủ khi bạn cần hỗ trợ.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const color = STATUS_COLOR[item.orderStatus] ?? STATUS_COLOR.default;
          const date = item.completedAt
            ? new Date(item.completedAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
            : '';
          return (
            <Pressable style={styles.card} onPress={() => item.orderStatus === 'COMPLETED' && router.push('/(customer)/completed')}>
              <View style={styles.cardTop}>
                <View style={styles.serviceIcon}><Ionicons name="construct-outline" size={20} color={customer.accent} /></View>
                <View style={styles.cardCopy}>
                  <Text style={styles.serviceName}>{item.serviceName}</Text>
                  <Text style={styles.code}>{item.orderCode}</Text>
                </View>
                <View style={[styles.statusChip, { backgroundColor: `${color}18` }]}>
                  <Text style={[styles.statusText, { color }]}>{(ORDER_STATUS_LABEL as Record<string, string>)[item.orderStatus] ?? item.orderStatus}</Text>
                </View>
              </View>
              <View style={styles.addressRow}>
                <Ionicons name="location-outline" size={15} color="#98A2B3" />
                <Text style={styles.address} numberOfLines={1}>{item.addressText}</Text>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.partnerName}>{item.partnerName ? `Thợ: ${item.partnerName}` : 'Không có thợ nhận đơn'}</Text>
                {item.rating ? <View style={styles.ratingRow}>{Array.from({ length: item.rating }).map((_, index) => <Ionicons key={index} name="star" size={12} color="#F59E0B" />)}</View> : null}
                <View style={styles.amountBox}>
                  {item.totalAmount > 0 && <Text style={styles.amount}>{formatVND(item.totalAmount)}</Text>}
                  <Text style={styles.date}>{date}</Text>
                </View>
              </View>
            </Pressable>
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
  eyebrow: { color: customer.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  headerTitle: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  headerSub: { color: '#667085', fontSize: 12, marginTop: 4 },
  headerAction: { width: 40, height: 40, borderRadius: 14, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  summaryCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, backgroundColor: '#FFF7ED', borderRadius: 16, borderWidth: 1, borderColor: customer.border, marginBottom: 14 },
  summaryIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  summaryCopy: { flex: 1, gap: 2 },
  summaryTitle: { color: '#172033', fontSize: 13, fontWeight: '800' },
  summarySub: { color: '#667085', fontSize: 11, lineHeight: 15 },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 2 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#EAECF0' },
  filterChipOn: { backgroundColor: customer.accent, borderColor: customer.accent },
  filterText: { color: '#667085', fontSize: 12, fontWeight: '700' },
  filterTextOn: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, gap: 11, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 7, elevation: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  serviceIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  cardCopy: { flex: 1, gap: 2 },
  serviceName: { color: '#172033', fontSize: 14, fontWeight: '800' },
  code: { color: '#98A2B3', fontSize: 11, fontWeight: '700' },
  statusChip: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  statusText: { fontSize: 10, fontWeight: '900' },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  address: { flex: 1, color: '#667085', fontSize: 12 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  partnerName: { flex: 1, color: '#344054', fontSize: 11, fontWeight: '600' },
  ratingRow: { flexDirection: 'row', gap: 1 },
  amountBox: { alignItems: 'flex-end' },
  amount: { color: customer.accent, fontSize: 14, fontWeight: '900' },
  date: { color: '#98A2B3', fontSize: 10, marginTop: 2 },
  emptyBox: { alignItems: 'center', paddingVertical: 68, gap: 8 },
  emptyIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: '#344054', fontSize: 15, fontWeight: '800', marginTop: 4 },
  emptySub: { color: '#98A2B3', fontSize: 12 },
});
