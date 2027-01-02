import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  acceptOrderExecutionApi,
  completeMockDepositApi,
  disputeOrderEarlySettlement,
  extractOrderApiError,
  fetchOrderExecution,
  initiateFinalPaymentApi,
  proposeOrderResumeDate,
  reportOrderNoShowApi,
  reportOrderProgress,
  rescheduleOrderExecutionApi,
  respondOrderResumeDate,
  resumeOrderSpraying,
  startOrderSpraying,
  type OrderStatus,
} from '../../api/order';
import { fetchMyPartnerProfile } from '../../api/partner';
import { DatePickerField } from '../DatePickerField';
import { AgriColors } from '../../constants/theme';
import { formatVND } from '../../domain/money';
import { pickAndUploadPublicPhoto } from '../../features/partner/imagePickerUpload';
import { toast } from '../../ui/feedback';

interface Props {
  orderId: string;
  orderStatus: OrderStatus;
  isFarmerOwner: boolean;
  isAssignedPartner: boolean;
}

const EXECUTION_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'SCHEDULED',
  'IN_PROGRESS',
  'PARTIALLY_DONE',
  'PENDING_ACCEPTANCE',
  'AWAITING_ACCEPTANCE',
  'AWAITING_FINAL_PAYMENT',
  'COMPLETED',
  'DISPUTED',
]);

export function OrderExecutionPanel({
  orderId,
  orderStatus,
  isFarmerOwner,
  isAssignedPartner,
}: Props) {
  const queryClient = useQueryClient();

  const [showUnfinishedForm, setShowUnfinishedForm] = useState(false);
  const [sprayedAreaInput, setSprayedAreaInput] = useState('');
  const [unfinishedReason, setUnfinishedReason] = useState('');
  const [logPhotoUrl, setLogPhotoUrl] = useState('');
  const [uploadingLogPhoto, setUploadingLogPhoto] = useState(false);

  const [resumeDateInput, setResumeDateInput] = useState('');
  const [selectedResumeDroneId, setSelectedResumeDroneId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [showDisputeForm, setShowDisputeForm] = useState(false);

  const [showRescheduleForm, setShowRescheduleForm] = useState(false);
  const [rescheduleDateInput, setRescheduleDateInput] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [showNoShowForm, setShowNoShowForm] = useState(false);
  const [noShowReason, setNoShowReason] = useState('');
  const [showAcceptRejectForm, setShowAcceptRejectForm] = useState(false);
  const [acceptRejectReason, setAcceptRejectReason] = useState('');

  const enabled = EXECUTION_STATUSES.has(orderStatus);

  const execQuery = useQuery({
    queryKey: ['order-execution', orderId],
    queryFn: () => fetchOrderExecution(orderId),
    enabled,
    retry: false,
  });

  const partnerQuery = useQuery({
    queryKey: ['partner-me'],
    queryFn: fetchMyPartnerProfile,
    enabled: enabled && isAssignedPartner && orderStatus === 'PARTIALLY_DONE',
    retry: false,
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['order-execution', orderId] }),
      queryClient.invalidateQueries({ queryKey: ['order-detail', orderId] }),
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
      queryClient.invalidateQueries({ queryKey: ['my-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['orders-mine'] }),
      queryClient.invalidateQueries({ queryKey: ['partner-offers'] }),
    ]);
  };

  const startMutation = useMutation({
    mutationFn: () => startOrderSpraying(orderId),
    onSuccess: async () => {
      await refreshAll();
      toast.success('Đã bắt đầu phun', 'Đơn hàng đã chuyển sang trạng thái Đang phun.');
    },
    onError: (err) => toast.error('Không thể bắt đầu phun', extractOrderApiError(err).message),
  });

  const progressMutation = useMutation({
    mutationFn: (payload: {
      completed: boolean;
      sprayedAreaHa: number;
      unfinishedReason?: string | null;
      flightLogPhotoUrl?: string | null;
    }) => reportOrderProgress(orderId, payload),
    onSuccess: async (res) => {
      await refreshAll();
      setShowUnfinishedForm(false);
      setSprayedAreaInput('');
      setUnfinishedReason('');
      setLogPhotoUrl('');
      if (res.status === 'PENDING_ACCEPTANCE') {
        toast.success('Đã hoàn thành phun', 'Đơn hàng đã chuyển sang Chờ nghiệm thu.');
      } else if (res.status === 'SCHEDULED') {
        toast.info('Đã đưa về Đã lên lịch', 'Diện tích 0 ha — hãy hẹn ngày bay mới theo luồng dời lịch.');
      } else {
        toast.info(
          'Đã ghi nhận Chưa hoàn thành',
          res.resumeDate
            ? `Đơn nhiều ngày sẽ phun tiếp vào ${res.resumeDate}.`
            : `Đã phun ${res.sprayedAreaHa}/${res.measuredAreaHa} ha. Chọn ngày phun tiếp trước ${res.resumeDeadline ?? ''}.`,
        );
      }
    },
    onError: (err) => toast.error('Cập nhật tiến độ thất bại', extractOrderApiError(err).message),
  });

  const proposeMutation = useMutation({
    mutationFn: (dateStr: string) => proposeOrderResumeDate(orderId, dateStr),
    onSuccess: async () => {
      await refreshAll();
      setResumeDateInput('');
      toast.success('Đã gửi đề xuất ngày phun tiếp', 'Đang chờ khách hàng xác nhận trước ngày hẹn.');
    },
    onError: (err) => toast.error('Ngày phun tiếp không hợp lệ', extractOrderApiError(err).message),
  });

  const respondMutation = useMutation({
    mutationFn: (accept: boolean) => respondOrderResumeDate(orderId, accept),
    onSuccess: async (_res, accept) => {
      await refreshAll();
      toast.success(
        accept ? 'Đã đồng ý ngày phun tiếp' : 'Đã từ chối ngày phun tiếp',
        accept
          ? 'Lịch phun tiếp đã được chốt cho hai bên.'
          : 'Đơn sẽ chuyển Quản trị viên xác nhận diện tích để kết thúc sớm.',
      );
    },
    onError: (err) => toast.error('Không thể phản hồi', extractOrderApiError(err).message),
  });

  const resumeMutation = useMutation({
    mutationFn: () => resumeOrderSpraying(orderId, selectedResumeDroneId),
    onSuccess: async () => {
      await refreshAll();
      toast.success('Đang phun tiếp', 'Đơn hàng đã quay lại trạng thái Đang phun.');
    },
    onError: (err) => toast.error('Không thể phun tiếp', extractOrderApiError(err).message),
  });

  const disputeMutation = useMutation({
    mutationFn: (reason: string) => disputeOrderEarlySettlement(orderId, reason),
    onSuccess: async () => {
      await refreshAll();
      setShowDisputeForm(false);
      setDisputeReason('');
      toast.info('Đã gửi khiếu nại quyết toán', 'Quản trị viên sẽ xem xét lại diện tích đã phun.');
    },
    onError: (err) => toast.error('Không thể gửi khiếu nại', extractOrderApiError(err).message),
  });

  const acceptOrderMutation = useMutation({
    mutationFn: (payload: { accepted: boolean; comment?: string }) =>
      acceptOrderExecutionApi(orderId, payload.accepted, payload.comment),
    onSuccess: async (res, vars) => {
      await refreshAll();
      setShowAcceptRejectForm(false);
      setAcceptRejectReason('');
      if (!vars.accepted) {
        toast.info('Đã gửi khiếu nại nghiệm thu', 'Quản trị viên sẽ hỗ trợ giải quyết.');
      } else if (res.status === 'COMPLETED') {
        toast.success('Nghiệm thu & hoàn tất đơn', 'Đơn hàng đã hoàn thành.');
      } else {
        toast.info(
          'Đã nghiệm thu đơn hàng',
          `Vui lòng thanh toán phần còn lại (${formatVND(res.bankRemainingDue)}).`,
        );
      }
    },
    onError: (err) => toast.error('Nghiệm thu thất bại', extractOrderApiError(err).message),
  });

  const payFinalMutation = useMutation({
    mutationFn: async () => {
      const checkout = await initiateFinalPaymentApi(orderId);
      return completeMockDepositApi(checkout.paymentId);
    },
    onSuccess: async () => {
      await refreshAll();
      toast.success('Thanh toán thành công', 'Đơn hàng đã hoàn tất thanh toán phần còn lại.');
    },
    onError: (err) => toast.error('Thanh toán thất bại', extractOrderApiError(err).message),
  });

  const rescheduleMutation = useMutation({
    mutationFn: () => rescheduleOrderExecutionApi(orderId, rescheduleDateInput, rescheduleReason.trim() || null),
    onSuccess: async () => {
      await refreshAll();
      setShowRescheduleForm(false);
      setRescheduleDateInput('');
      setRescheduleReason('');
      toast.success('Đã dời lịch bay', 'Ngày bay mới đã được cập nhật cho cả hai bên.');
    },
    onError: (err) => toast.error('Không thể dời lịch bay', extractOrderApiError(err).message),
  });

  const noShowMutation = useMutation({
    mutationFn: (reason: string) => reportOrderNoShowApi(orderId, reason),
    onSuccess: async () => {
      await refreshAll();
      setShowNoShowForm(false);
      setNoShowReason('');
      toast.success('Đã ghi nhận phi công không đến', 'Tiền cọc đã được hoàn 100% vào ví của bạn.');
    },
    onError: (err) => toast.error('Không thể báo không đến', extractOrderApiError(err).message),
  });

  if (!enabled) return null;

  const exec = execQuery.data;
  const approvedDrones = (partnerQuery.data?.drones ?? []).filter((d) => d.stateLabel === 'APPROVED');

  const handleUploadLogPhoto = async () => {
    try {
      setUploadingLogPhoto(true);
      const uploaded = await pickAndUploadPublicPhoto('library');
      if (uploaded) {
        setLogPhotoUrl(uploaded.remoteValue);
        toast.success('Đã đính kèm ảnh nhật ký bay');
      }
    } catch (err) {
      toast.error('Tải ảnh thất bại', extractOrderApiError(err).message);
    } finally {
      setUploadingLogPhoto(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons name="airplane-outline" size={18} color={AgriColors.primary} />
        <Text style={styles.title}>Thực thi & Tiến độ phun</Text>
      </View>

      {exec ? (
        <View style={styles.progressBox}>
          <Text style={styles.progressLine}>
            Đã phun: <Text style={styles.bold}>{exec.sprayedAreaHa} ha</Text> / {exec.measuredAreaHa} ha
            {' • '}Còn lại: <Text style={styles.bold}>{exec.remainingAreaHa} ha</Text>
          </Text>
          {exec.plannedDays > 1 ? (
            <Text style={styles.subLine}>
              Kế hoạch nhiều ngày: đã bay {exec.daysFlown}/{exec.plannedDays} ngày
            </Text>
          ) : null}
          {exec.resumeDate ? (
            <Text style={styles.highlightLine}>Ngày phun tiếp đã chốt: {exec.resumeDate}</Text>
          ) : null}
          {exec.proposedResumeDate ? (
            <Text style={styles.warnLine}>
              Ngày phun tiếp đang chờ khách duyệt: {exec.proposedResumeDate}
            </Text>
          ) : null}
          {exec.resumeDeadline && !exec.resumeDate ? (
            <Text style={styles.subLine}>Hạn phun tiếp tối đa (3 ngày): {exec.resumeDeadline}</Text>
          ) : null}
        </View>
      ) : null}

      {/* SCHEDULED: Phi công bắt đầu phun + Dời lịch / Khách báo phi công không đến (#7) */}
      {orderStatus === 'SCHEDULED' ? (
        <View style={styles.stack}>
          {isAssignedPartner ? (
            <Pressable
              disabled={startMutation.isPending}
              onPress={() => startMutation.mutate()}
              style={styles.primaryBtn}
            >
              {startMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Bắt đầu phun</Text>
              )}
            </Pressable>
          ) : null}

          <View style={styles.rowGap}>
            {(isAssignedPartner || isFarmerOwner) ? (
              <Pressable
                onPress={() => setShowRescheduleForm((v) => !v)}
                style={[styles.outlineBtn, styles.flex]}
              >
                <Text style={styles.outlineBtnText}>Dời lịch bay</Text>
              </Pressable>
            ) : null}
            {isFarmerOwner ? (
              <Pressable
                onPress={() => setShowNoShowForm((v) => !v)}
                style={[styles.dangerBtn, styles.flex]}
              >
                <Text style={styles.primaryBtnText}>Phi công không đến</Text>
              </Pressable>
            ) : null}
          </View>

          {showRescheduleForm ? (
            <View style={styles.formBox}>
              <Text style={styles.label}>Chọn ngày bay mới</Text>
              <DatePickerField
                value={rescheduleDateInput}
                onChange={setRescheduleDateInput}
                placeholder="Chọn ngày bay mới"
                minimumDate={new Date()}
                modalTitle="Ngày bay mới"
              />
              <TextInput
                style={styles.input}
                placeholder="Lý do dời lịch (không bắt buộc)"
                value={rescheduleReason}
                onChangeText={setRescheduleReason}
              />
              <Pressable
                disabled={!rescheduleDateInput || rescheduleMutation.isPending}
                onPress={() => rescheduleMutation.mutate()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Xác nhận dời lịch</Text>
              </Pressable>
            </View>
          ) : null}

          {showNoShowForm ? (
            <View style={styles.formBox}>
              <Text style={styles.label}>Lý do báo phi công không đến</Text>
              <TextInput
                style={styles.input}
                placeholder="Ví dụ: Đã quá giờ hẹn nhưng không liên lạc được phi công"
                value={noShowReason}
                onChangeText={setNoShowReason}
              />
              <Pressable
                disabled={!noShowReason.trim() || noShowMutation.isPending}
                onPress={() => noShowMutation.mutate(noShowReason.trim())}
                style={styles.dangerBtn}
              >
                <Text style={styles.primaryBtnText}>Xác nhận báo không đến & Hoàn cọc</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* #1: Khách hàng nghiệm thu đơn khi PENDING_ACCEPTANCE / AWAITING_ACCEPTANCE */}
      {isFarmerOwner && (orderStatus === 'PENDING_ACCEPTANCE' || orderStatus === 'AWAITING_ACCEPTANCE') ? (
        <View style={styles.formBox}>
          <Text style={styles.label}>
            Phi công đã báo hoàn thành phun. Vui lòng kiểm tra vườn và nghiệm thu đơn hàng:
          </Text>
          <View style={styles.rowGap}>
            <Pressable
              disabled={acceptOrderMutation.isPending}
              onPress={() => acceptOrderMutation.mutate({ accepted: true })}
              style={[styles.primaryBtn, styles.flex]}
            >
              <Text style={styles.primaryBtnText}>Nghiệm thu</Text>
            </Pressable>
            <Pressable
              disabled={acceptOrderMutation.isPending}
              onPress={() => setShowAcceptRejectForm((v) => !v)}
              style={[styles.dangerBtn, styles.flex]}
            >
              <Text style={styles.primaryBtnText}>Không đồng ý</Text>
            </Pressable>
          </View>
          {showAcceptRejectForm ? (
            <View style={styles.stack}>
              <TextInput
                style={styles.input}
                placeholder="Nhập lý do chưa đồng ý nghiệm thu..."
                value={acceptRejectReason}
                onChangeText={setAcceptRejectReason}
              />
              <Pressable
                disabled={!acceptRejectReason.trim() || acceptOrderMutation.isPending}
                onPress={() =>
                  acceptOrderMutation.mutate({ accepted: false, comment: acceptRejectReason.trim() })
                }
                style={styles.dangerBtn}
              >
                <Text style={styles.primaryBtnText}>Gửi khiếu nại</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* #2: Khách hàng thanh toán phần tiền còn thiếu (AWAITING_FINAL_PAYMENT) */}
      {isFarmerOwner && orderStatus === 'AWAITING_FINAL_PAYMENT' ? (
        <View style={styles.formBox}>
          <Text style={styles.label}>
            Đơn hàng đang chờ thanh toán phần tiền còn lại để hoàn tất.
          </Text>
          <Pressable
            disabled={payFinalMutation.isPending}
            onPress={() => payFinalMutation.mutate()}
            style={styles.primaryBtn}
          >
            {payFinalMutation.isPending ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Thanh toán phần còn thiếu</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {/* Phi công: IN_PROGRESS -> Hoàn thành / Chưa hoàn thành */}
      {isAssignedPartner && orderStatus === 'IN_PROGRESS' ? (
        <View style={styles.stack}>
          <View style={styles.rowGap}>
            <Pressable
              disabled={progressMutation.isPending}
              onPress={() =>
                progressMutation.mutate({
                  completed: true,
                  sprayedAreaHa: exec?.remainingAreaHa ?? 0,
                  flightLogPhotoUrl: logPhotoUrl || null,
                })
              }
              style={[styles.primaryBtn, styles.flex]}
            >
              <Text style={styles.primaryBtnText}>Hoàn thành</Text>
            </Pressable>

            <Pressable
              disabled={progressMutation.isPending}
              onPress={() => setShowUnfinishedForm((v) => !v)}
              style={[styles.outlineBtn, styles.flex]}
            >
              <Text style={styles.outlineBtnText}>Chưa hoàn thành</Text>
            </Pressable>
          </View>

          {showUnfinishedForm ? (
            <View style={styles.formBox}>
              <Text style={styles.label}>Diện tích đã phun hôm nay (ha) — nhập 0 nếu chưa phun được</Text>
              <TextInput
                style={styles.input}
                placeholder="Ví dụ: 3.0"
                keyboardType="decimal-pad"
                value={sprayedAreaInput}
                onChangeText={setSprayedAreaInput}
              />
              <Text style={styles.label}>Lý do chưa hoàn thành</Text>
              <TextInput
                style={styles.input}
                placeholder="Trời mưa, hết pin, gió lớn..."
                value={unfinishedReason}
                onChangeText={setUnfinishedReason}
              />
              <Pressable
                disabled={uploadingLogPhoto}
                onPress={() => void handleUploadLogPhoto()}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>
                  {logPhotoUrl ? 'Đã đính kèm ảnh nhật ký bay' : 'Đính kèm ảnh nhật ký bay (bằng chứng)'}
                </Text>
              </Pressable>
              <Pressable
                disabled={progressMutation.isPending}
                onPress={() => {
                  const normalized = sprayedAreaInput.trim().replace(',', '.');
                  const area = Number(normalized);
                  if (!Number.isFinite(area) || area < 0) {
                    toast.error('Diện tích không hợp lệ', 'Nhập số >= 0 (ha).');
                    return;
                  }
                  progressMutation.mutate({
                    completed: false,
                    sprayedAreaHa: area,
                    unfinishedReason: unfinishedReason.trim() || null,
                    flightLogPhotoUrl: logPhotoUrl || null,
                  });
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Gửi báo cáo chưa hoàn thành</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Phi công: PARTIALLY_DONE -> Đề xuất ngày phun tiếp hoặc Phun tiếp */}
      {isAssignedPartner && orderStatus === 'PARTIALLY_DONE' && exec ? (
        <View style={styles.stack}>
          {!exec.resumeDate ? (
            <View style={styles.formBox}>
              <Text style={styles.label}>Chọn ngày phun tiếp (trong hạn {exec.resumeDeadline ?? '3 ngày'})</Text>
              <DatePickerField
                value={resumeDateInput}
                onChange={setResumeDateInput}
                placeholder="Chọn ngày phun tiếp"
                minimumDate={new Date()}
                modalTitle="Ngày phun tiếp"
              />
              <Pressable
                disabled={!resumeDateInput || proposeMutation.isPending}
                onPress={() => proposeMutation.mutate(resumeDateInput)}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Gửi ngày phun tiếp cho khách</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.formBox}>
              <Text style={styles.label}>Chọn máy bay phun tiếp (có thể đổi sang máy khác đã duyệt):</Text>
              {approvedDrones.map((d) => {
                const active = selectedResumeDroneId === d.id;
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => setSelectedResumeDroneId(d.id)}
                    style={[styles.droneChip, active && styles.droneChipActive]}
                  >
                    <Text style={[styles.droneChipText, active && styles.droneChipTextActive]}>
                      {d.brand} {d.modelName} ({d.serialNumber})
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                disabled={resumeMutation.isPending}
                onPress={() => resumeMutation.mutate()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Phun tiếp</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}

      {/* Khách hàng: Xác nhận ngày phun tiếp */}
      {isFarmerOwner && orderStatus === 'PARTIALLY_DONE' && exec?.proposedResumeDate ? (
        <View style={styles.formBox}>
          <Text style={styles.label}>
            Phi công đề xuất phun tiếp phần còn lại ({exec.remainingAreaHa} ha) vào ngày{' '}
            {exec.proposedResumeDate}. Bạn có đồng ý không?
          </Text>
          <View style={styles.rowGap}>
            <Pressable
              disabled={respondMutation.isPending}
              onPress={() => respondMutation.mutate(true)}
              style={[styles.primaryBtn, styles.flex]}
            >
              <Text style={styles.primaryBtnText}>Đồng ý</Text>
            </Pressable>
            <Pressable
              disabled={respondMutation.isPending}
              onPress={() => respondMutation.mutate(false)}
              style={[styles.dangerBtn, styles.flex]}
            >
              <Text style={styles.primaryBtnText}>Từ chối (Kết thúc sớm)</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Quyết toán kết thúc sớm + nút Không đồng ý (khiếu nại) cho khách */}
      {exec?.earlySettlementTotal != null ? (
        <View style={styles.settlementBox}>
          <Text style={styles.bold}>Quyết toán kết thúc sớm</Text>
          <Text style={styles.subLine}>
            Tổng tiền phần đã phun: {formatVND(exec.earlySettlementTotal)}
          </Text>
          {exec.earlySettlementFinalDue != null ? (
            <Text style={styles.subLine}>
              {exec.earlySettlementFinalDue > 0
                ? `Cần thanh toán thêm: ${formatVND(exec.earlySettlementFinalDue)}`
                : exec.earlySettlementFinalDue < 0
                  ? `Hoàn cọc dư vào ví: ${formatVND(Math.abs(exec.earlySettlementFinalDue))}`
                  : 'Đã thanh toán đủ bằng tiền cọc.'}
            </Text>
          ) : null}
          {isFarmerOwner && (orderStatus === 'AWAITING_FINAL_PAYMENT' || orderStatus === 'COMPLETED') ? (
            <View style={styles.stack}>
              <Pressable
                onPress={() => setShowDisputeForm((v) => !v)}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>Không đồng ý diện tích (Khiếu nại)</Text>
              </Pressable>
              {showDisputeForm ? (
                <View style={styles.stack}>
                  <TextInput
                    style={styles.input}
                    placeholder="Nhập lý do không đồng ý diện tích đã phun..."
                    value={disputeReason}
                    onChangeText={setDisputeReason}
                  />
                  <Pressable
                    disabled={!disputeReason.trim() || disputeMutation.isPending}
                    onPress={() => disputeMutation.mutate(disputeReason.trim())}
                    style={styles.dangerBtn}
                  >
                    <Text style={styles.primaryBtnText}>Gửi khiếu nại</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Lịch sử nhật ký các lần phun */}
      {exec && exec.logs.length > 0 ? (
        <View style={styles.logsBox}>
          <Text style={styles.label}>Nhật ký các lần phun ({exec.logs.length})</Text>
          {exec.logs.map((l, idx) => (
            <Text key={l.id} style={styles.subLine}>
              • Lần {idx + 1} ({l.flightDate}): {l.sprayedAreaHa} ha
              {l.unfinishedReason ? ` — ${l.unfinishedReason}` : ''}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  progressBox: {
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    padding: 10,
    gap: 4,
  },
  progressLine: {
    fontSize: 13,
    color: '#111827',
  },
  bold: {
    fontWeight: '700',
    color: '#0F766E',
  },
  subLine: {
    fontSize: 12,
    color: '#4B5563',
  },
  highlightLine: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  warnLine: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  stack: {
    gap: 8,
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
  },
  flex: {
    flex: 1,
  },
  formBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 10,
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
  },
  input: {
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    fontSize: 13,
    color: '#111827',
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 11,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  dangerBtn: {
    minHeight: 44,
    borderRadius: 11,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  outlineBtn: {
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AgriColors.primary,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: AgriColors.primary,
  },
  droneChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  droneChipActive: {
    borderColor: AgriColors.primary,
    backgroundColor: '#F0FDFA',
  },
  droneChipText: {
    fontSize: 12,
    color: '#374151',
  },
  droneChipTextActive: {
    fontWeight: '700',
    color: '#0F766E',
  },
  settlementBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCD34D',
    padding: 10,
    gap: 6,
  },
  logsBox: {
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 8,
    gap: 4,
  },
});
