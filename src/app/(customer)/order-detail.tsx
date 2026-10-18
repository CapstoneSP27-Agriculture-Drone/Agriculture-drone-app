/**
 * CustomerOrderDetailScreen — Native
 * Chi tiết một đơn đã kết thúc trong lịch sử: trạng thái, bảng kê phí, thanh toán, dòng thời gian.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { Order, getOrder } from '../../api/orders';
import { formatVND } from '../../domain/money';
import { ORDER_STATUS_LABEL } from '../../domain/status';
import { OrderPhotoGallery } from '../../components/OrderPhotoGallery';

const customer = AuthPalettes.customer;

const fmt = (iso?: string | null) => {
  if (!iso) return '--/--/----';
  try {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '--/--/----' : d.toLocaleString('vi-VN');
  } catch {
    return '--/--/----';
  }
};

export default function OrderDetailScreen() {
  const layout = useResponsiveLayout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    getOrder(String(id))
      .then(setOrder)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Không tải được đơn.'));
  }, [id]);

  const total = order ? order.quote?.totalAmount ?? order.payment?.amount ?? order.callOutFee ?? 0 : 0;
  const history = order && Array.isArray(order.history) ? [...order.history].reverse() : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityLabel="Quay lại">
            <Ionicons name="arrow-back" size={22} color="#172033" />
          </TouchableOpacity>
          <Text style={styles.title}>Chi tiết đơn</Text>
        </View>

        {!order && !error && <ActivityIndicator color={customer.accent} style={{ marginTop: 24 }} />}
        {!!error && <Text style={styles.error}>{error}</Text>}

        {order && (
          <>
            <View style={styles.card}>
              <Text style={styles.service}>{order.serviceName}</Text>
              <Text style={styles.muted}>{order.orderCode} · {fmt(order.createdAt)}</Text>
              <View style={styles.chip}><Text style={styles.chipText}>{ORDER_STATUS_LABEL[order.status] ?? order.status}</Text></View>
              <View style={styles.row}>
                <Ionicons name="location-outline" size={16} color="#5F6B7A" />
                <Text style={styles.body}>{order.addressText}</Text>
              </View>
              {!!order.note && <Text style={styles.body}>Ghi chú: {order.note}</Text>}
              {!!order.partner?.fullName && <Text style={styles.body}>Thợ: {order.partner.fullName}</Text>}
              {!!order.cancellationReason && <Text style={styles.body}>Lý do hủy: {order.cancellationReason}</Text>}
              <OrderPhotoGallery
                photoUrls={order.photoUrls}
                label="Ảnh sự cố đính kèm"
                thumbSize={72}
                accentColor={customer.accent}
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.section}>Chi phí</Text>
              <View style={styles.line}><Text style={styles.body}>Phí gọi thợ</Text><Text style={styles.amount}>{formatVND(order.callOutFee)}</Text></View>
              {order.quote?.items.map((it) => (
                <View key={it.id} style={styles.line}>
                  <Text style={[styles.body, { flex: 1 }]}>{it.description}</Text>
                  <Text style={styles.amount}>{it.itemType === 'DISCOUNT' ? '-' : ''}{formatVND(it.lineAmount)}</Text>
                </View>
              ))}
              <View style={[styles.line, styles.totalLine]}>
                <Text style={styles.section}>Tổng</Text>
                <Text style={[styles.amount, { color: customer.accent }]}>{formatVND(total)}</Text>
              </View>
              {order.payment && (
                <Text style={styles.muted}>
                  {order.payment.status === 'CONFIRMED' ? 'Đã thanh toán tiền mặt' : 'Chưa xác nhận thanh toán'}
                </Text>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.section}>Dòng thời gian</Text>
              {history.map((h, i) => (
                <View key={`${h.at}-${i}`} style={styles.timelineRow}>
                  <View style={styles.dot} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body}>{ORDER_STATUS_LABEL[h.to] ?? h.to}</Text>
                    <Text style={styles.muted}>{fmt(h.at)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  title: { color: '#172033', fontSize: 24, fontWeight: '900' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: '#EEF2F6' },
  service: { color: '#172033', fontSize: 18, fontWeight: '800' },
  section: { color: '#172033', fontSize: 15, fontWeight: '800' },
  muted: { color: '#5F6B7A', fontSize: 12 },
  body: { color: '#344054', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { alignSelf: 'flex-start', backgroundColor: customer.soft, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { color: customer.accent, fontSize: 12, fontWeight: '800' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  totalLine: { borderTopWidth: 1, borderTopColor: '#EEF2F6', paddingTop: 8 },
  amount: { color: '#172033', fontSize: 14, fontWeight: '800' },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: customer.accent, marginTop: 5 },
  error: { color: '#B42318', fontSize: 13, textAlign: 'center' },
});
