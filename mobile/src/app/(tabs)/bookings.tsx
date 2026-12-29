import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  acceptPartnerOfferApi,
  extractOrderApiError,
  fetchMyOrdersApi,
  fetchPartnerOffersApi,
  type OrderResponse,
  type OrderStatus,
  type PartnerOfferResponse,
} from '../../api/order';
import { fetchMyUser } from '../../api/user';
import { AgriColors } from '../../constants/theme';
import { FontFamilies } from '../../constants/typography';
import { formatVND } from '../../domain/money';
import { CROP_GROUP_LABELS } from '../../features/garden/types';
import {
  formatIsoDateVN,
  ORDER_STATUS_META,
} from '../../features/orders/orderHelpers';
import { useServerCountdown } from '../../features/orders/useServerCountdown';
import { confirm, toast } from '../../ui/feedback';

type FarmerFilter = 'ALL' | 'PENDING_PARTNER' | 'AWAITING_DEPOSIT' | 'SCHEDULED' | 'CANCELLED';
type PartnerTab = 'OFFERS' | 'ORDERS';

const FARMER_FILTERS: Array<{ key: FarmerFilter; label: string }> = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING_PARTNER', label: 'Chờ đối tác' },
  { key: 'AWAITING_DEPOSIT', label: 'Chờ cọc' },
  { key: 'SCHEDULED', label: 'Đã lên lịch' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

function StatusPill({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status] ?? ORDER_STATUS_META.DRAFT;
  return (
    <View style={[styles.badge, { backgroundColor: meta.bg, borderColor: meta.border }]}>
      <Text style={[styles.badgeText, { color: meta.text }]}>{meta.label}</Text>
    </View>
  );
}

const CountdownBadge = memo(function CountdownBadge({
  keyId,
  expiresAt,
  labelPrefix,
  onExpired,
}: {
  keyId: string;
  expiresAt: string | null;
  labelPrefix: string;
  onExpired: () => void;
}) {
  const { expired, formatted } = useServerCountdown({
    keyId,
    expiresAt,
    active: Boolean(expiresAt),
    onExpired,
  });

  if (!expiresAt) return null;

  return (
    <View style={[styles.countdownPill, expired ? styles.countdownExpired : styles.countdownActive]}>
      <Ionicons
        name="time-outline"
        size={13}
        color={expired ? '#B91C1C' : '#B45309'}
      />
      <Text style={[styles.countdownText, expired ? styles.countdownTextExpired : null]}>
        {expired ? 'Đã hết hạn' : labelPrefix ? `${labelPrefix} ${formatted}` : formatted}
      </Text>
    </View>
  );
});

function OrderListCard({
  order,
  onPress,
  onExpired,
}: {
  order: OrderResponse;
  onPress: () => void;
  onExpired: () => void;
}) {
  const countdownTarget =
    order.status === 'PENDING_PARTNER'
      ? order.offerExpiresAt
      : order.status === 'AWAITING_DEPOSIT'
        ? order.holdExpiresAt
        : null;
  const countdownLabel = order.status === 'PENDING_PARTNER' ? 'Chờ nhận:' : 'Hạn cọc:';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
      accessibilityRole="button"
    >
      <View style={styles.cardHeader}>
        <Text style={styles.orderCode}>{order.orderCode}</Text>
        <StatusPill status={order.status} />
      </View>

      <Text style={styles.gardenName} numberOfLines={1}>
        {order.fieldName || 'Thửa ruộng'}
      </Text>

      <View style={styles.metaRow}>
        <Ionicons name="calendar-outline" size={14} color="#475569" />
        <Text style={styles.metaText}>
          Ngày bay: {formatIsoDateVN(order.flightDate)} • {Number(order.areaHa ?? 0).toFixed(2)} ha
        </Text>
      </View>

      {order.partnerDisplayName ? (
        <View style={styles.metaRow}>
          <Ionicons name="shield-checkmark-outline" size={14} color={AgriColors.primary} />
          <Text style={styles.metaText} numberOfLines={1}>
            Đối tác: {order.partnerDisplayName}
          </Text>
        </View>
      ) : order.status === 'PENDING_PARTNER' ? (
        <View style={styles.metaRow}>
          <Ionicons name="radio-outline" size={14} color="#B45309" />
          <Text style={styles.metaText}>
            Đã gửi tới {order.offeredPartnerCount} đối tác phù hợp (Vòng {order.matchingRoundNo})
          </Text>
        </View>
      ) : null}

      <View style={styles.cardFooter}>
        <View style={styles.footerLeft}>
          {countdownTarget ? (
            <CountdownBadge
              keyId={order.id}
              expiresAt={countdownTarget}
              labelPrefix={countdownLabel}
              onExpired={onExpired}
            />
          ) : order.pricing ? (
            <Text style={styles.depositHint}>
              Cọc 50%: {formatVND(order.pricing.depositAmount)}
            </Text>
          ) : (
            <Text style={styles.depositHint}>Chưa có báo giá</Text>
          )}
        </View>

        <View style={styles.priceBlock}>
          {order.pricing ? (
            <Text style={styles.priceText}>{formatVND(order.pricing.quotedTotal)}</Text>
          ) : (
            <Text style={styles.chevronHint}>Chi tiết</Text>
          )}
          <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
        </View>
      </View>
    </Pressable>
  );
}

function PartnerOfferCard({
  offer,
  accepting,
  onAccept,
  onExpired,
}: {
  offer: PartnerOfferResponse;
  accepting: boolean;
  onAccept: (offer: PartnerOfferResponse, droneId: string) => void;
  onExpired: () => void;
}) {
  const [selectedDroneId, setSelectedDroneId] = useState<string | null>(
    offer.eligibleDrones[0]?.id ?? null,
  );
  const [expired, setExpired] = useState(false);

  const handleOfferExpired = useCallback(() => {
    setExpired(true);
    onExpired();
  }, [onExpired]);

  const activeDroneId =
    selectedDroneId && offer.eligibleDrones.some((d) => d.id === selectedDroneId)
      ? selectedDroneId
      : offer.eligibleDrones[0]?.id ?? null;

  const canAccept = Boolean(activeDroneId) && !expired && !accepting;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.offerCodeWrap}>
          <Text style={styles.orderCode}>{offer.orderCode}</Text>
          <View style={styles.distancePill}>
            <Ionicons name="navigate-outline" size={12} color={AgriColors.primary} />
            <Text style={styles.distanceText}>{Number(offer.distanceKm ?? 0).toFixed(1)} km</Text>
          </View>
        </View>

        <CountdownBadge
          keyId={offer.offerId}
          expiresAt={offer.offerExpiresAt}
          labelPrefix=""
          onExpired={handleOfferExpired}
        />
      </View>

      <Text style={styles.gardenName} numberOfLines={1}>
        {offer.fieldName}
      </Text>

      <View style={styles.tagRow}>
        {offer.cropGroup ? (
          <View style={styles.infoTag}>
            <Text style={styles.infoTagText}>{CROP_GROUP_LABELS[offer.cropGroup] ?? offer.cropGroup}</Text>
          </View>
        ) : null}
        <View style={styles.infoTag}>
          <Text style={styles.infoTagText}>{Number(offer.areaHa ?? 0).toFixed(2)} ha</Text>
        </View>
        {offer.difficultTerrain ? (
          <View style={styles.warningTag}>
            <Text style={styles.warningTagText}>Địa hình khó (+20%)</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.metaRow}>
        <Ionicons name="calendar-outline" size={14} color="#475569" />
        <Text style={styles.metaText}>Ngày bay: {formatIsoDateVN(offer.flightDate)}</Text>
      </View>

      {offer.addressText || offer.province ? (
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={14} color="#475569" />
          <Text style={styles.metaText} numberOfLines={1}>
            {[offer.addressText, offer.province].filter(Boolean).join(', ')}
          </Text>
        </View>
      ) : null}

      {offer.pesticideNote ? (
        <View style={styles.noteBox}>
          <Text style={styles.noteText} numberOfLines={2}>
            Thuốc/ghi chú: {offer.pesticideNote}
          </Text>
        </View>
      ) : null}

      <View style={styles.earningRow}>
        <Text style={styles.earningLabel}>Thu nhập dự kiến (sau phí sàn)</Text>
        <Text style={styles.earningValue}>{formatVND(offer.estimatedEarning)}</Text>
      </View>

      {offer.eligibleDrones.length > 0 ? (
        <View style={styles.dronePickerSection}>
          <Text style={styles.dronePickerLabel}>Chọn thiết bị bay:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.droneChipRow}>
            {offer.eligibleDrones.map((drone) => {
              const selected = drone.id === activeDroneId;
              return (
                <Pressable
                  key={drone.id}
                  onPress={() => setSelectedDroneId(drone.id)}
                  style={[styles.droneChip, selected ? styles.droneChipSelected : null]}
                >
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                    size={15}
                    color={selected ? AgriColors.primary : '#94A3B8'}
                  />
                  <Text
                    style={[styles.droneChipText, selected ? styles.droneChipTextSelected : null]}
                    numberOfLines={1}
                  >
                    {drone.modelName} ({drone.serialNumber})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : (
        <Text style={styles.noDroneText}>
          Bạn chưa có drone đủ sức chứa / còn hạn giấy tờ cho ngày bay này.
        </Text>
      )}

      <Pressable
        disabled={!canAccept}
        onPress={() => {
          if (activeDroneId) {
            onAccept(offer, activeDroneId);
          }
        }}
        style={({ pressed }) => [
          styles.acceptBtn,
          !canAccept ? styles.btnDisabled : pressed ? styles.acceptBtnPressed : null,
        ]}
      >
        {accepting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <>
            <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.acceptBtnText}>
              {expired ? 'Đã hết hạn nhận' : 'Nhận đơn ngay'}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

export default function BookingsTab() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [farmerFilter, setFarmerFilter] = useState<FarmerFilter>('ALL');
  const [partnerTab, setPartnerTab] = useState<PartnerTab>('OFFERS');
  const [acceptingOrderId, setAcceptingOrderId] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
  });

  const isPartner = meQuery.data?.role === 'PARTNER' || meQuery.data?.role === 'PILOT';

  const ordersQuery = useQuery({
    queryKey: ['my-orders'],
    queryFn: fetchMyOrdersApi,
  });

  const offersQuery = useQuery({
    queryKey: ['partner-offers'],
    queryFn: fetchPartnerOffersApi,
    enabled: isPartner,
  });

  const { refetch: refetchOrders } = ordersQuery;
  const { refetch: refetchOffers } = offersQuery;

  const handleManualRefresh = useCallback(() => {
    void refetchOrders();
    if (isPartner) {
      void refetchOffers();
    }
  }, [isPartner, refetchOrders, refetchOffers]);

  // Refetch once each time the tab gains focus (deps are stable, never query objects)
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: ['my-orders'], refetchType: 'active' });
      if (isPartner) {
        void queryClient.invalidateQueries({ queryKey: ['partner-offers'], refetchType: 'active' });
      }
    }, [isPartner, queryClient]),
  );

  const handleOfferListExpired = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['partner-offers'], refetchType: 'active' });
  }, [queryClient]);

  const handleOrderListExpired = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['my-orders'], refetchType: 'active' });
  }, [queryClient]);

  const acceptMutation = useMutation({
    mutationFn: ({ orderId, droneId }: { orderId: string; droneId: string }) =>
      acceptPartnerOfferApi(orderId, { droneId }),
    onSuccess: (acceptedOrder) => {
      setAcceptingOrderId(null);
      toast.success('Đã nhận hợp đồng', 'Chờ khách xác nhận và đặt cọc trong 30 phút.');
      void queryClient.invalidateQueries({ queryKey: ['partner-offers'] });
      void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      router.push(`/orders/${acceptedOrder.id}` as Href);
    },
    onError: (err) => {
      setAcceptingOrderId(null);
      const parsed = extractOrderApiError(err);
      if (parsed.code === 'ORDER_TAKEN') {
        toast.warning('Đơn đã có người nhận');
        void queryClient.invalidateQueries({ queryKey: ['partner-offers'] });
        void offersQuery.refetch();
        return;
      }
      if (parsed.code === 'OFFER_EXPIRED') {
        toast.warning('Lời mời đã hết hạn');
        void offersQuery.refetch();
        return;
      }
      toast.error('Không thể nhận đơn', parsed.message);
    },
  });

  const handleConfirmAccept = useCallback(
    (offer: PartnerOfferResponse, droneId: string) => {
      void (async () => {
        const chosen = offer.eligibleDrones.find((d) => d.id === droneId);
        const ok = await confirm({
          variant: 'info',
          title: 'Xác nhận nhận hợp đồng?',
          message: `Đơn ${offer.orderCode} • ${Number(offer.areaHa ?? 0).toFixed(2)} ha • ngày ${formatIsoDateVN(offer.flightDate)}${chosen ? ` với drone ${chosen.modelName}` : ''}. Khách sẽ có 30 phút để đặt cọc 50%.`,
          cancelText: 'Hủy',
          confirmText: 'Nhận đơn',
        });
        if (!ok) return;
        setAcceptingOrderId(offer.orderId);
        acceptMutation.mutate({ orderId: offer.orderId, droneId });
      })();
    },
    [acceptMutation],
  );

  const filteredFarmerOrders = useMemo(() => {
    const all = ordersQuery.data ?? [];
    if (farmerFilter === 'ALL') return all;
    return all.filter((o) => o.status === farmerFilter);
  }, [ordersQuery.data, farmerFilter]);

  const isRefreshing = ordersQuery.isRefetching || (isPartner && offersQuery.isRefetching);
  const offersCount = offersQuery.data?.length ?? 0;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerTopRow}>
          <View>
            <Text style={styles.headerTitle}>
              {isPartner ? 'Hợp đồng & Đơn mới' : 'Hợp đồng bay'}
            </Text>
            <Text style={styles.headerSubtitle}>
              {isPartner
                ? 'Nhận đơn gần bạn và theo dõi lịch đã chốt'
                : 'Tạo hợp đồng phun thuốc và theo dõi đặt cọc'}
            </Text>
          </View>

          {!isPartner ? (
            <Pressable
              onPress={() => router.push('/orders/create' as Href)}
              style={({ pressed }) => [styles.createBtn, pressed ? styles.createBtnPressed : null]}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.createBtnText}>Tạo đơn</Text>
            </Pressable>
          ) : null}
        </View>

        {isPartner ? (
          <View style={styles.segmentedBar}>
            <Pressable
              onPress={() => setPartnerTab('OFFERS')}
              style={[styles.segmentItem, partnerTab === 'OFFERS' ? styles.segmentItemActive : null]}
            >
              <Text style={[styles.segmentText, partnerTab === 'OFFERS' ? styles.segmentTextActive : null]}>
                Đơn mới quanh bạn{offersCount > 0 ? ` (${offersCount})` : ''}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setPartnerTab('ORDERS')}
              style={[styles.segmentItem, partnerTab === 'ORDERS' ? styles.segmentItemActive : null]}
            >
              <Text style={[styles.segmentText, partnerTab === 'ORDERS' ? styles.segmentTextActive : null]}>
                Hợp đồng đã nhận
              </Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {FARMER_FILTERS.map((tab) => {
              const active = farmerFilter === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setFarmerFilter(tab.key)}
                  style={[styles.filterPill, active ? styles.filterPillActive : null]}
                >
                  <Text style={[styles.filterPillText, active ? styles.filterPillTextActive : null]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {isPartner && partnerTab === 'OFFERS' ? (
        <FlatList
          data={offersQuery.data ?? []}
          keyExtractor={(item) => item.offerId}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleManualRefresh}
              colors={[AgriColors.primary]}
              tintColor={AgriColors.primary}
            />
          }
          renderItem={({ item }) => (
            <PartnerOfferCard
              offer={item}
              accepting={acceptingOrderId === item.orderId && acceptMutation.isPending}
              onAccept={handleConfirmAccept}
              onExpired={handleOfferListExpired}
            />
          )}
          ListEmptyComponent={
            offersQuery.isLoading ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator size="large" color={AgriColors.primary} />
                <Text style={styles.emptySubtitle}>Đang tải danh sách đơn quanh bạn...</Text>
              </View>
            ) : (
              <View style={styles.emptyBox}>
                <Ionicons name="radio-outline" size={44} color="#94A3B8" />
                <Text style={styles.emptyTitle}>Chưa có đơn mới quanh bạn</Text>
                <Text style={styles.emptySubtitle}>
                  Khi nông dân tạo hợp đồng phù hợp bán kính và sức chứa ngày bay, đơn sẽ hiển thị tại đây.
                </Text>
              </View>
            )
          }
        />
      ) : (
        <FlatList
          data={isPartner ? ordersQuery.data ?? [] : filteredFarmerOrders}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleManualRefresh}
              colors={[AgriColors.primary]}
              tintColor={AgriColors.primary}
            />
          }
          renderItem={({ item }) => (
            <OrderListCard
              order={item}
              onPress={() => router.push(`/orders/${item.id}` as Href)}
              onExpired={handleOrderListExpired}
            />
          )}
          ListEmptyComponent={
            ordersQuery.isLoading ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator size="large" color={AgriColors.primary} />
                <Text style={styles.emptySubtitle}>Đang tải danh sách hợp đồng...</Text>
              </View>
            ) : (
              <View style={styles.emptyBox}>
                <Ionicons name="document-text-outline" size={44} color="#94A3B8" />
                <Text style={styles.emptyTitle}>Chưa có hợp đồng nào</Text>
                <Text style={styles.emptySubtitle}>
                  {isPartner
                    ? 'Các hợp đồng bạn đã nhận sẽ xuất hiện tại đây.'
                    : 'Bấm nút "Tạo đơn" để đặt lịch phun thuốc cho thửa ruộng đã duyệt.'}
                </Text>
                {!isPartner ? (
                  <Pressable
                    onPress={() => router.push('/orders/create' as Href)}
                    style={styles.emptyCtaBtn}
                  >
                    <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.emptyCtaText}>Tạo hợp đồng bay đầu tiên</Text>
                  </Pressable>
                ) : null}
              </View>
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F6F7F9',
  },
  header: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 20,
    lineHeight: 26,
    color: '#111827',
  },
  headerSubtitle: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
    color: '#6B7280',
    marginTop: 2,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AgriColors.primary,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 12,
  },
  createBtnPressed: {
    backgroundColor: AgriColors.primaryDark,
  },
  createBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 4,
    marginTop: 12,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    height: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentItemActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  segmentText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#4B5563',
  },
  segmentTextActive: {
    fontFamily: FontFamilies.robotoBold,
    color: AgriColors.primary,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 12,
  },
  filterPill: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: AgriColors.primarySoft,
    borderColor: AgriColors.primary,
  },
  filterPillText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#374151',
  },
  filterPillTextActive: {
    fontFamily: FontFamilies.robotoBold,
    color: AgriColors.primary,
  },
  listContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  cardPressed: {
    backgroundColor: '#F9FAFB',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  offerCodeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderCode: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#374151',
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: AgriColors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  distanceText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
    color: AgriColors.primary,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
  },
  gardenName: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 16,
    color: '#111827',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#374151',
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    gap: 8,
  },
  footerLeft: {
    flexShrink: 1,
  },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  countdownActive: {
    backgroundColor: '#FEF3C7',
  },
  countdownExpired: {
    backgroundColor: '#FEE2E2',
  },
  countdownText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
    color: '#B45309',
  },
  countdownTextExpired: {
    color: '#B91C1C',
  },
  depositHint: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#6B7280',
  },
  priceBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  priceText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: AgriColors.primary,
  },
  chevronHint: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#6B7280',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  infoTag: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  infoTagText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#374151',
  },
  warningTag: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  warningTagText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
    color: '#B45309',
  },
  noteBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  noteText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#334155',
  },
  earningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDFA',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  earningLabel: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#0F766E',
  },
  earningValue: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#0F766E',
  },
  dronePickerSection: {
    gap: 6,
  },
  dronePickerLabel: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#374151',
  },
  droneChipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  droneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 36,
  },
  droneChipSelected: {
    borderColor: AgriColors.primary,
    backgroundColor: AgriColors.primarySoft,
  },
  droneChipText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#374151',
  },
  droneChipTextSelected: {
    fontFamily: FontFamilies.robotoBold,
    color: AgriColors.primary,
  },
  noDroneText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#B91C1C',
  },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    marginTop: 2,
  },
  acceptBtnPressed: {
    backgroundColor: AgriColors.primaryDark,
  },
  btnDisabled: {
    backgroundColor: '#9CA3AF',
  },
  acceptBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 16,
    color: '#111827',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 19,
    color: '#6B7280',
    textAlign: 'center',
  },
  emptyCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    backgroundColor: AgriColors.primary,
    paddingHorizontal: 18,
    height: 44,
    borderRadius: 12,
  },
  emptyCtaText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
