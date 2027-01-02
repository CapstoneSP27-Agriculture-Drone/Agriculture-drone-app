import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getEstimatedServerNowMs } from '../../api/client';
import {
  cancelOrderApi,
  completeMockDepositApi,
  confirmAndInitDepositApi,
  extractOrderApiError,
  fetchOrderDetailApi,
  type DepositCheckoutResponse,
  type OrderResponse,
} from '../../api/order';
import { fetchMyUser } from '../../api/user';
import { OrderExecutionPanel } from '../../components/orders/OrderExecutionPanel';
import { AgriColors } from '../../constants/theme';
import { FontFamilies } from '../../constants/typography';
import { formatVND } from '../../domain/money';
import { CROP_GROUP_LABELS } from '../../features/garden/types';
import {
  CANCEL_REASON_LABELS,
  CONTRACT_STATUS_LABELS,
  formatDateTimeVN,
  formatIsoDateVN,
  isWithinFreeCancelWindow,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  PAYMENT_TYPE_LABELS,
} from '../../features/orders/orderHelpers';
import { useServerCountdown } from '../../features/orders/useServerCountdown';
import { confirm, toast } from '../../ui/feedback';

const OrderDeadlineBanner = memo(function OrderDeadlineBanner({
  orderId,
  status,
  expiresAt,
  onExpired,
}: {
  orderId: string;
  status: OrderResponse['status'];
  expiresAt: string;
  onExpired: () => void;
}) {
  const { expired, formatted } = useServerCountdown({
    keyId: orderId,
    expiresAt,
    active: true,
    onExpired,
  });

  return (
    <View
      style={[
        styles.countdownBanner,
        expired ? styles.countdownBannerExpired : null,
      ]}
    >
      <Ionicons
        name="time-outline"
        size={18}
        color={expired ? '#B91C1C' : '#B45309'}
      />
      <Text
        style={[
          styles.countdownBannerText,
          expired ? styles.countdownBannerTextExpired : null,
        ]}
      >
        {expired
          ? 'Đã hết thời hạn — đang đồng bộ lại trạng thái đơn...'
          : status === 'PENDING_PARTNER'
            ? `Hạn chờ đối tác nhận đơn: ${formatted}`
            : `Hạn giữ chỗ & đặt cọc 50%: ${formatted}`}
      </Text>
    </View>
  );
});

export default function OrderDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = typeof id === 'string' ? id : '';

  const [contractExpanded, setContractExpanded] = useState(false);
  const [checkoutInfo, setCheckoutInfo] = useState<DepositCheckoutResponse | null>(null);

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
  });

  const orderQuery = useQuery({
    queryKey: ['order-detail', orderId],
    queryFn: () => fetchOrderDetailApi(orderId),
    enabled: Boolean(orderId),
  });

  const order = orderQuery.data;
  const currentUserId = meQuery.data?.id;
  const isFarmerOwner = Boolean(order && currentUserId && order.farmerId === currentUserId);
  const isAssignedPartner = Boolean(order && currentUserId && order.partnerId === currentUserId);

  const activeDeadline =
    order?.status === 'PENDING_PARTNER'
      ? order.offerExpiresAt
      : order?.status === 'AWAITING_DEPOSIT'
        ? order.holdExpiresAt
        : null;

  const [deadlineExpired, setDeadlineExpired] = useState(false);

  useEffect(() => {
    setDeadlineExpired(false);
  }, [activeDeadline]);

  const handleCountdownExpired = useCallback(() => {
    setDeadlineExpired(true);
    void queryClient.invalidateQueries({ queryKey: ['order-detail', orderId], refetchType: 'active' });
    void queryClient.invalidateQueries({ queryKey: ['my-orders'], refetchType: 'active' });
  }, [orderId, queryClient]);

  const pendingDepositPayment = useMemo(() => {
    const fromPayments = order?.payments?.find(
      (p) => p.type === 'DEPOSIT' && p.status === 'PENDING',
    );
    if (fromPayments) {
      return {
        paymentId: fromPayments.id,
        amount: fromPayments.amount,
        gatewayRef: fromPayments.gatewayRef,
        provider: fromPayments.provider,
      };
    }
    if (checkoutInfo && order?.status === 'AWAITING_DEPOSIT') {
      return {
        paymentId: checkoutInfo.paymentId,
        amount: checkoutInfo.amount,
        gatewayRef: checkoutInfo.gatewayRef,
        provider: checkoutInfo.provider,
      };
    }
    return null;
  }, [order, checkoutInfo]);

  const initDepositMutation = useMutation({
    mutationFn: () => confirmAndInitDepositApi(orderId),
    onSuccess: (checkout) => {
      setCheckoutInfo(checkout);
      toast.success(
        'Đã khởi tạo giao dịch cọc',
        'Bấm "Thanh toán cọc (Sandbox)" để hoàn tất giữ lịch.',
      );
      void orderQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
    },
    onError: (err) => {
      const parsed = extractOrderApiError(err);
      toast.error('Không thể khởi tạo cọc', parsed.message);
      if (parsed.code === 'HOLD_EXPIRED') {
        void orderQuery.refetch();
      }
    },
  });

  const mockPayMutation = useMutation({
    mutationFn: (paymentId: string) => completeMockDepositApi(paymentId),
    onSuccess: (res) => {
      if (res.outcome === 'LATE_PAYMENT_REFUNDED') {
        toast.warning(
          'Quá hạn giữ chỗ 30 phút',
          'Thanh toán đến muộn đã được hệ thống hoàn tiền tự động.',
        );
      } else {
        toast.success(
          'Thanh toán cọc thành công',
          'Hợp đồng đã lên lịch và mở SĐT liên hệ hai bên.',
        );
      }
      setCheckoutInfo(null);
      void orderQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
    },
    onError: (err) => {
      const parsed = extractOrderApiError(err);
      toast.error('Thanh toán cọc thất bại', parsed.message);
      void orderQuery.refetch();
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (reason: string) => cancelOrderApi(orderId, { reason }),
    onSuccess: (updated: OrderResponse) => {
      if (updated.status === 'PENDING_PARTNER') {
        toast.warning(
          'Đã hủy & báo lại đối tác khác',
          `Đơn đã được chuyển sang vòng ${updated.matchingRoundNo}.`,
        );
      } else {
        toast.success('Đã hủy hợp đồng');
      }
      setCheckoutInfo(null);
      void queryClient.invalidateQueries({ queryKey: ['order-detail', orderId] });
      void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['partner-offers'] });
    },
    onError: (err) => {
      const parsed = extractOrderApiError(err);
      toast.error('Không thể hủy hợp đồng', parsed.message);
      void orderQuery.refetch();
    },
  });

  const handleCancelPress = useCallback(() => {
    if (!order) return;
    void (async () => {
      let message = 'Bạn có chắc chắn muốn hủy hợp đồng này?';
      if (isFarmerOwner) {
        if (order.status === 'SCHEDULED') {
          const free = isWithinFreeCancelWindow(order.depositPaidAt, getEstimatedServerNowMs());
          message = free
            ? 'Bạn đang trong vòng 24 giờ sau khi đặt cọc. Hủy bây giờ sẽ được hoàn 100% tiền cọc.'
            : 'Đã quá 24 giờ kể từ khi đặt cọc. Nếu hủy hợp đồng lúc này, bạn sẽ mất toàn bộ tiền cọc 50%.';
        } else {
          message = 'Hủy trước khi đặt cọc sẽ không phát sinh bất kỳ chi phí nào.';
        }
      } else if (isAssignedPartner) {
        message =
          order.status === 'SCHEDULED'
            ? 'Hủy hợp đồng đã cọc sẽ bị ghi nhận 1 lần vi phạm và hoàn 100% tiền cọc cho khách. Nếu còn ≥ 7 ngày, hệ thống sẽ báo lại cho đối tác khác.'
            : 'Hủy hợp đồng sau khi đã nhận sẽ bị ghi nhận 1 lần vi phạm trên hồ sơ đối tác.';
      }

      const ok = await confirm({
        variant: 'danger',
        title: 'Xác nhận hủy hợp đồng?',
        message,
        cancelText: 'Giữ lại',
        confirmText: 'Xác nhận hủy',
      });
      if (!ok) return;
      cancelMutation.mutate(
        isFarmerOwner ? 'Khách hàng hủy qua ứng dụng' : 'Đối tác hủy qua ứng dụng',
      );
    })();
  }, [order, isFarmerOwner, isAssignedPartner, cancelMutation]);

  const handleCallPhone = useCallback((phone: string) => {
    void Linking.openURL(`tel:${phone}`).catch(() => {
      toast.warning('Không thể mở trình gọi điện', phone);
    });
  }, []);

  const canCancel = Boolean(
    order &&
      (isFarmerOwner || isAssignedPartner) &&
      (order.status === 'PENDING_PARTNER' ||
        order.status === 'AWAITING_DEPOSIT' ||
        order.status === 'SCHEDULED'),
  );

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
        >
          <Ionicons name="arrow-back" size={22} color="#111827" />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Chi tiết hợp đồng</Text>
          {order ? <Text style={styles.headerSub}>{order.orderCode}</Text> : null}
        </View>
        <View style={styles.headerSpacer} />
      </View>

      {orderQuery.isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={AgriColors.primary} />
          <Text style={styles.mutedText}>Đang tải thông tin hợp đồng...</Text>
        </View>
      ) : orderQuery.isError || !order ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={44} color="#DC2626" />
          <Text style={styles.errorTitle}>Không tải được hợp đồng</Text>
          <Text style={styles.mutedText}>{extractOrderApiError(orderQuery.error).message}</Text>
          <Pressable
            onPress={() => {
              void orderQuery.refetch();
            }}
            style={styles.retryBtn}
          >
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 36 }]}
          refreshControl={
            <RefreshControl
              refreshing={orderQuery.isRefetching}
              onRefresh={() => {
                void orderQuery.refetch();
              }}
              colors={[AgriColors.primary]}
              tintColor={AgriColors.primary}
            />
          }
        >
          {/* Status + Server-synced countdown */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Trạng thái</Text>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: (ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.DRAFT).bg,
                    borderColor: (ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.DRAFT).border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: (ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.DRAFT).text },
                  ]}
                >
                  {(ORDER_STATUS_META[order.status] ?? ORDER_STATUS_META.DRAFT).label}
                </Text>
              </View>
            </View>

            {activeDeadline ? (
              <OrderDeadlineBanner
                orderId={order.id}
                status={order.status}
                expiresAt={activeDeadline}
                onExpired={handleCountdownExpired}
              />
            ) : null}

            {order.status === 'CANCELLED' ? (
              <View style={styles.cancelBanner}>
                <Ionicons name="close-circle-outline" size={18} color="#B91C1C" />
                <View style={styles.flex}>
                  <Text style={styles.cancelBannerTitle}>
                    {order.cancelReason
                      ? CANCEL_REASON_LABELS[order.cancelReason]
                      : 'Hợp đồng đã hủy'}
                  </Text>
                  {order.cancellationReason ? (
                    <Text style={styles.cancelBannerText}>{order.cancellationReason}</Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {order.status === 'PENDING_PARTNER' ? (
              <Text style={styles.mutedText}>
                Đang gửi yêu cầu vòng {order.matchingRoundNo} tới {order.offeredPartnerCount} đối tác
                đủ điều kiện quanh thửa ruộng.
              </Text>
            ) : null}
          </View>

          <OrderExecutionPanel
            orderId={order.id}
            orderStatus={order.status}
            isFarmerOwner={isFarmerOwner}
            isAssignedPartner={isAssignedPartner}
          />

          {/* Deposit & Sandbox mock payment action */}
          {isFarmerOwner && order.status === 'AWAITING_DEPOSIT' ? (
            <View style={styles.depositActionCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.depositActionTitle}>Xác nhận & Đặt cọc 50%</Text>
                {order.pricing ? (
                  <Text style={styles.depositAmountText}>
                    {formatVND(order.pricing.depositAmount)}
                  </Text>
                ) : null}
              </View>

              <Text style={styles.mutedText}>
                Sau khi đặt cọc thành công, lịch bay sẽ được khóa cứng và số điện thoại hai bên sẽ
                tự động mở khóa.
              </Text>

              {!pendingDepositPayment ? (
                <Pressable
                  disabled={deadlineExpired || initDepositMutation.isPending}
                  onPress={() => {
                    initDepositMutation.mutate();
                  }}
                  style={({ pressed }) => [
                    styles.primaryActionBtn,
                    deadlineExpired || initDepositMutation.isPending
                      ? styles.btnDisabled
                      : pressed
                        ? styles.primaryActionBtnPressed
                        : null,
                  ]}
                >
                  {initDepositMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="shield-checkmark-outline" size={18} color="#FFFFFF" />
                      <Text style={styles.primaryActionBtnText}>
                        Xác nhận hợp đồng & Khởi tạo cọc 50%
                      </Text>
                    </>
                  )}
                </Pressable>
              ) : (
                <View style={styles.sandboxBox}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sandboxLabel}>Mã giao dịch</Text>
                    <Text style={styles.sandboxValue}>
                      {pendingDepositPayment.gatewayRef ?? pendingDepositPayment.paymentId.slice(0, 8)}
                    </Text>
                  </View>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sandboxLabel}>Số tiền cần cọc</Text>
                    <Text style={styles.sandboxValue}>
                      {formatVND(pendingDepositPayment.amount)}
                    </Text>
                  </View>

                  <Pressable
                    disabled={deadlineExpired || mockPayMutation.isPending}
                    onPress={() => {
                      mockPayMutation.mutate(pendingDepositPayment.paymentId);
                    }}
                    style={({ pressed }) => [
                      styles.sandboxPayBtn,
                      deadlineExpired || mockPayMutation.isPending
                        ? styles.btnDisabled
                        : pressed
                          ? styles.sandboxPayBtnPressed
                          : null,
                    ]}
                  >
                    {mockPayMutation.isPending ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="card-outline" size={18} color="#FFFFFF" />
                        <Text style={styles.primaryActionBtnText}>
                          Thanh toán cọc (Sandbox)
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}

          {/* Contact info (masked until SCHEDULED) */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Thông tin liên hệ & Thiết bị</Text>

            {!order.phonesUnlocked ? (
              <View style={styles.lockedPhoneBanner}>
                <Ionicons name="lock-closed-outline" size={16} color="#475569" />
                <Text style={styles.lockedPhoneText}>
                  Số điện thoại hai bên được ẩn cho đến khi khách hoàn tất đặt cọc 50% (SCHEDULED).
                </Text>
              </View>
            ) : null}

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Nông dân</Text>
              <Text style={styles.infoValue}>{order.farmerName || 'Khách hàng'}</Text>
            </View>
            {order.phonesUnlocked && order.farmerPhone ? (
              <Pressable
                onPress={() => handleCallPhone(order.farmerPhone as string)}
                style={styles.phoneChip}
              >
                <Ionicons name="call-outline" size={15} color={AgriColors.primary} />
                <Text style={styles.phoneChipText}>{order.farmerPhone}</Text>
              </Pressable>
            ) : null}

            {order.partnerDisplayName ? (
              <>
                <View style={styles.divider} />
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Đối tác bay</Text>
                  <Text style={styles.infoValue}>{order.partnerDisplayName}</Text>
                </View>
                {order.phonesUnlocked && order.partnerPhone ? (
                  <Pressable
                    onPress={() => handleCallPhone(order.partnerPhone as string)}
                    style={styles.phoneChip}
                  >
                    <Ionicons name="call-outline" size={15} color={AgriColors.primary} />
                    <Text style={styles.phoneChipText}>{order.partnerPhone}</Text>
                  </Pressable>
                ) : null}
                {order.droneModelName ? (
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Thiết bị bay</Text>
                    <Text style={styles.infoValue}>
                      {order.droneModelName}
                      {order.droneSerialNumber ? ` (${order.droneSerialNumber})` : ''}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}
          </View>

          {/* Field & flight info */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Thông tin thửa ruộng & Lịch bay</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Thửa ruộng</Text>
              <Text style={styles.infoValue}>{order.fieldName || '—'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Cây trồng</Text>
              <Text style={styles.infoValue}>
                {order.cropGroup ? CROP_GROUP_LABELS[order.cropGroup] ?? order.cropGroup : '—'}
                {order.cropType ? ` (${order.cropType})` : ''}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Diện tích</Text>
              <Text style={styles.infoValue}>
                {Number(order.areaHa ?? 0).toFixed(2)} ha
                {order.difficultTerrain ? ' • Địa hình khó' : ''}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Ngày bay</Text>
              <Text style={styles.infoValue}>{formatIsoDateVN(order.flightDate)}</Text>
            </View>
            {order.fieldAddress || order.serviceProvince ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Địa chỉ</Text>
                <Text style={[styles.infoValue, styles.infoValueMultiline]}>
                  {[order.fieldAddress, order.serviceProvince].filter(Boolean).join(', ')}
                </Text>
              </View>
            ) : null}
            {order.pesticideNote ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>Ghi chú thuốc / yêu cầu:</Text>
                <Text style={styles.noteBody}>{order.pesticideNote}</Text>
              </View>
            ) : null}
          </View>

          {/* Line-item pricing breakdown */}
          {order.pricing ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Báo giá tách dòng</Text>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Phí bay ({Number(order.areaHa ?? 0).toFixed(2)} ha)</Text>
                <Text style={styles.infoValue}>{formatVND(order.pricing.flyFee)}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>
                  Phí di chuyển ({Number(order.pricing.distanceKm ?? 0).toFixed(1)} km)
                </Text>
                <Text style={styles.infoValue}>{formatVND(order.pricing.travelFee)}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Phụ phí địa hình khó</Text>
                <Text style={styles.infoValue}>{formatVND(order.pricing.surcharge)}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Quãng đường bay ước tính</Text>
                <Text style={styles.infoValue}>
                  {Number(order.pricing.estimatedFlightKm ?? 0).toFixed(2)} km
                </Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.rowBetween}>
                <Text style={styles.totalLabel}>Tổng giá trị hợp đồng</Text>
                <Text style={styles.totalValue}>{formatVND(order.pricing.quotedTotal)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.depositRowLabel}>Tiền cọc giữ lịch (50%)</Text>
                <Text style={styles.depositRowValue}>{formatVND(order.pricing.depositAmount)}</Text>
              </View>
            </View>
          ) : null}

          {/* Electronic Contract Summary */}
          {order.contract ? (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Hợp đồng điện tử</Text>
                <Text style={styles.contractStatusText}>
                  {CONTRACT_STATUS_LABELS[order.contract.status] ?? order.contract.status}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Số hợp đồng</Text>
                <Text style={styles.infoValue}>{order.contract.contractNo}</Text>
              </View>
              {order.contract.confirmedAt ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Khách xác nhận lúc</Text>
                  <Text style={styles.infoValue}>{formatDateTimeVN(order.contract.confirmedAt)}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => setContractExpanded((prev) => !prev)}
                style={styles.expandToggle}
              >
                <Text style={styles.expandToggleText}>
                  {contractExpanded ? 'Ẩn nội dung hợp đồng' : 'Xem toàn văn hợp đồng'}
                </Text>
                <Ionicons
                  name={contractExpanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={AgriColors.primary}
                />
              </Pressable>

              {contractExpanded ? (
                <View style={styles.contractSnapshotBox}>
                  <Text style={styles.contractSnapshotText}>{order.contract.contentSnapshot}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Payments & Refunds History */}
          {order.payments.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Lịch sử thanh toán & hoàn tiền</Text>
              {order.payments.map((p) => {
                const pMeta = PAYMENT_STATUS_META[p.status] ?? PAYMENT_STATUS_META.PENDING;
                return (
                  <View key={p.id} style={styles.paymentItem}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.paymentType}>
                        {PAYMENT_TYPE_LABELS[p.type] ?? p.type}
                      </Text>
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: pMeta.bg, borderColor: pMeta.border },
                        ]}
                      >
                        <Text style={[styles.statusBadgeText, { color: pMeta.text }]}>
                          {pMeta.label}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.rowBetween}>
                      <Text style={styles.paymentMeta}>{formatDateTimeVN(p.paidAt ?? p.createdAt)}</Text>
                      <Text style={styles.paymentAmount}>{formatVND(p.amount)}</Text>
                    </View>
                    {p.note ? <Text style={styles.paymentNote}>{p.note}</Text> : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* Cancel action */}
          {canCancel ? (
            <Pressable
              disabled={cancelMutation.isPending}
              onPress={handleCancelPress}
              style={({ pressed }) => [
                styles.cancelBtn,
                cancelMutation.isPending ? styles.cancelBtnDisabled : pressed ? styles.cancelBtnPressed : null,
              ]}
            >
              {cancelMutation.isPending ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <>
                  <Ionicons name="close-circle-outline" size={18} color="#DC2626" />
                  <Text style={styles.cancelBtnText}>Hủy hợp đồng</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6F7F9' },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    color: '#111827',
  },
  headerSub: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#6B7280',
  },
  headerSpacer: { width: 40 },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  errorTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 16,
    color: '#111827',
  },
  mutedText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 19,
    color: '#6B7280',
  },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 10,
    backgroundColor: AgriColors.primary,
    justifyContent: 'center',
  },
  retryBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  content: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 8,
  },
  depositActionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    padding: 14,
    gap: 10,
  },
  depositActionTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#1D4ED8',
  },
  depositAmountText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    color: '#1D4ED8',
  },
  sandboxBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 12,
    gap: 8,
  },
  sandboxLabel: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#475569',
  },
  sandboxValue: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#0F172A',
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#2563EB',
  },
  primaryActionBtnPressed: {
    backgroundColor: '#1D4ED8',
  },
  sandboxPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    marginTop: 4,
  },
  sandboxPayBtnPressed: {
    backgroundColor: AgriColors.primaryDark,
  },
  btnDisabled: {
    backgroundColor: '#9CA3AF',
  },
  primaryActionBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#111827',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
  },
  countdownBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: 10,
    padding: 10,
  },
  countdownBannerExpired: {
    backgroundColor: '#FEE2E2',
  },
  countdownBannerText: {
    flex: 1,
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#B45309',
  },
  countdownBannerTextExpired: {
    color: '#B91C1C',
  },
  cancelBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    padding: 10,
  },
  cancelBannerTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#B91C1C',
  },
  cancelBannerText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#7F1D1D',
    marginTop: 2,
  },
  lockedPhoneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 10,
  },
  lockedPhoneText: {
    flex: 1,
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    lineHeight: 17,
    color: '#475569',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoLabel: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#6B7280',
  },
  infoValue: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#111827',
    textAlign: 'right',
    flexShrink: 1,
  },
  infoValueMultiline: {
    maxWidth: '65%',
  },
  phoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 6,
    backgroundColor: AgriColors.primarySoft,
    borderColor: AgriColors.primary,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    height: 32,
  },
  phoneChipText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: AgriColors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 4,
  },
  noteBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    gap: 3,
  },
  noteLabel: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
    color: '#475569',
  },
  noteBody: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#1E293B',
  },
  totalLabel: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#111827',
  },
  totalValue: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    color: AgriColors.primary,
  },
  depositRowLabel: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    color: '#1D4ED8',
  },
  depositRowValue: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#1D4ED8',
  },
  contractStatusText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 12,
    color: AgriColors.primary,
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  expandToggleText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: AgriColors.primary,
  },
  contractSnapshotBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
  },
  contractSnapshotText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    lineHeight: 19,
    color: '#374151',
  },
  paymentItem: {
    borderWidth: 1,
    borderColor: '#F3F4F6',
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  paymentType: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#111827',
  },
  paymentMeta: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#6B7280',
  },
  paymentAmount: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#111827',
  },
  paymentNote: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#4B5563',
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    marginTop: 4,
  },
  cancelBtnPressed: {
    backgroundColor: '#FEE2E2',
  },
  cancelBtnDisabled: {
    opacity: 0.6,
  },
  cancelBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#DC2626',
  },
});
