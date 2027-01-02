import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchMyGardens } from '../../api/garden';
import { createOrderApi, extractOrderApiError } from '../../api/order';
import { DatePickerField } from '../../components/DatePickerField';
import { AgriColors } from '../../constants/theme';
import { FontFamilies } from '../../constants/typography';
import { CROP_GROUP_LABELS } from '../../features/garden/types';
import {
  formatIsoDateVN,
  formatLocalDateToIso,
  getMinFlightDate,
} from '../../features/orders/orderHelpers';
import { toast } from '../../ui/feedback';

export default function CreateOrderScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const minFlightDate = useMemo(() => getMinFlightDate(), []);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [flightDate, setFlightDate] = useState<string>(() =>
    formatLocalDateToIso(minFlightDate),
  );
  const [pesticideNote, setPesticideNote] = useState('');

  const gardensQuery = useQuery({
    queryKey: ['my-gardens-approved'],
    queryFn: () => fetchMyGardens('APPROVED'),
  });

  const approvedGardens = gardensQuery.data ?? [];
  const activeFieldId =
    selectedFieldId && approvedGardens.some((g) => g.id === selectedFieldId)
      ? selectedFieldId
      : approvedGardens[0]?.id ?? null;

  const createMutation = useMutation({
    mutationFn: () =>
      createOrderApi({
        fieldId: activeFieldId as string,
        flightDate,
        pesticideNote: pesticideNote.trim() || null,
      }),
    onSuccess: (order) => {
      void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      if (order.status === 'CANCELLED' && order.cancelReason === 'NO_PARTNER') {
        toast.warning(
          'Chưa có đối tác phù hợp',
          'Chưa có đối tác trống lịch quanh vườn vào ngày này.',
        );
      } else {
        toast.success(
          'Đã tạo hợp đồng bay',
          `Đã gửi yêu cầu tới ${order.offeredPartnerCount} đối tác phù hợp.`,
        );
      }
      router.replace(`/orders/${order.id}` as Href);
    },
    onError: (err) => {
      const parsed = extractOrderApiError(err);
      toast.error('Không thể tạo hợp đồng', parsed.message);
    },
  });

  const canSubmit = Boolean(activeFieldId) && Boolean(flightDate) && !createMutation.isPending;

  const handleSubmit = () => {
    if (!activeFieldId) {
      toast.warning('Vui lòng chọn thửa ruộng đã duyệt');
      return;
    }
    if (!flightDate) {
      toast.warning('Vui lòng chọn ngày bay dự kiến');
      return;
    }
    createMutation.mutate();
  };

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
        <Text style={styles.headerTitle}>Tạo hợp đồng bay</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.noticeCard}>
            <Ionicons name="information-circle-outline" size={20} color="#1D4ED8" />
            <Text style={styles.noticeText}>
              Hệ thống sẽ tự động kiểm tra vùng cấm bay vào ngày đã chọn và gửi thông báo đồng loạt
              đến các đối tác phù hợp trong vòng 12 giờ.
            </Text>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>1. Chọn thửa ruộng đã duyệt</Text>

            {gardensQuery.isLoading ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={AgriColors.primary} />
                <Text style={styles.helperText}>Đang tải danh sách thửa ruộng...</Text>
              </View>
            ) : approvedGardens.length === 0 ? (
              <View style={styles.emptyGardenBox}>
                <Ionicons name="map-outline" size={32} color="#94A3B8" />
                <Text style={styles.emptyGardenTitle}>Chưa có thửa ruộng nào được duyệt</Text>
                <Text style={styles.helperText}>
                  Bạn cần có ít nhất 1 thửa ruộng trạng thái ĐÃ DUYỆT (APPROVED) để tạo hợp đồng bay.
                </Text>
                <Pressable
                  onPress={() => router.push('/(tabs)/map')}
                  style={styles.goMapBtn}
                >
                  <Text style={styles.goMapBtnText}>Mở bản đồ Ruộng</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.gardenList}>
                {approvedGardens.map((garden) => {
                  const selected = garden.id === activeFieldId;
                  const area = Number(garden.measuredAreaHa ?? garden.declaredAreaHa ?? 0);
                  return (
                    <Pressable
                      key={garden.id}
                      onPress={() => setSelectedFieldId(garden.id)}
                      style={[
                        styles.gardenCard,
                        selected ? styles.gardenCardSelected : null,
                      ]}
                    >
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={20}
                        color={selected ? AgriColors.primary : '#94A3B8'}
                      />
                      <View style={styles.gardenInfo}>
                        <Text style={styles.gardenName}>{garden.name}</Text>
                        <Text style={styles.gardenMeta}>
                          {CROP_GROUP_LABELS[garden.cropGroup] ?? garden.cropGroup} • {area.toFixed(2)} ha
                          {garden.difficultTerrain ? ' • Địa hình khó, có phụ phí' : ''}
                        </Text>
                        {garden.addressText || garden.province ? (
                          <Text style={styles.gardenAddress} numberOfLines={1}>
                            {[garden.addressText, garden.province].filter(Boolean).join(', ')}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>2. Chọn ngày bay dự kiến</Text>
            <DatePickerField
              value={flightDate}
              onChange={setFlightDate}
              minimumDate={minFlightDate}
              placeholder="Chọn ngày bay (DD/MM/YYYY)"
              modalTitle="Chọn ngày bay dự kiến"
            />
            <Text style={styles.helperText}>
              Ngày bay phải cách hôm nay tối thiểu 7 ngày (sớm nhất: {formatIsoDateVN(formatLocalDateToIso(minFlightDate))}).
            </Text>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>3. Ghi chú thuốc / yêu cầu (tùy chọn)</Text>
            <TextInput
              value={pesticideNote}
              onChangeText={setPesticideNote}
              placeholder="Ví dụ: Phun thuốc sinh học phòng rầy nâu, ưu tiên buổi sáng sớm..."
              placeholderTextColor="#9CA3AF"
              multiline
              maxLength={2000}
              textAlignVertical="top"
              style={styles.textArea}
            />
            <Text style={styles.charCount}>{pesticideNote.length}/2000</Text>
          </View>

          <View style={styles.policyBox}>
            <Text style={styles.policyTitle}>Chính sách đặt cọc & hủy đơn</Text>
            <Text style={styles.policyText}>• Khi đối tác nhận đơn, bạn có 30 phút để xác nhận & cọc 50%.</Text>
            <Text style={styles.policyText}>• Hủy trong vòng 24 giờ sau khi cọc: hoàn 100% tiền cọc.</Text>
            <Text style={styles.policyText}>• Hủy sau 24 giờ kể từ khi cọc: mất tiền cọc 50%.</Text>
          </View>

          <Pressable
            disabled={!canSubmit}
            onPress={() => {
              handleSubmit();
            }}
            style={({ pressed }) => [
              styles.submitBtn,
              !canSubmit ? styles.submitBtnDisabled : pressed ? styles.submitBtnPressed : null,
            ]}
          >
            {createMutation.isPending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
                <Text style={styles.submitBtnText}>Gửi yêu cầu & Tìm đối tác</Text>
              </>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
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
  headerTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    color: '#111827',
  },
  headerSpacer: { width: 40 },
  content: {
    padding: 16,
    gap: 14,
  },
  noticeCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#DBEAFE',
    borderColor: '#93C5FD',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  noticeText: {
    flex: 1,
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 19,
    color: '#1E3A8A',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 10,
  },
  sectionTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#111827',
  },
  helperText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    lineHeight: 17,
    color: '#6B7280',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  emptyGardenBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  emptyGardenTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#111827',
  },
  goMapBtn: {
    marginTop: 4,
    backgroundColor: AgriColors.primarySoft,
    borderWidth: 1,
    borderColor: AgriColors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 38,
    justifyContent: 'center',
  },
  goMapBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: AgriColors.primary,
  },
  gardenList: {
    gap: 8,
  },
  gardenCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  gardenCardSelected: {
    borderColor: AgriColors.primary,
    backgroundColor: AgriColors.primarySoft,
  },
  gardenInfo: {
    flex: 1,
    gap: 2,
  },
  gardenName: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    color: '#111827',
  },
  gardenMeta: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#374151',
  },
  gardenAddress: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    color: '#6B7280',
  },
  textArea: {
    minHeight: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 14,
    color: '#111827',
  },
  charCount: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 11,
    color: '#9CA3AF',
    textAlign: 'right',
  },
  policyBox: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  policyTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 13,
    color: '#92400E',
    marginBottom: 2,
  },
  policyText: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 12,
    lineHeight: 18,
    color: '#78350F',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 14,
    backgroundColor: AgriColors.primary,
  },
  submitBtnPressed: {
    backgroundColor: AgriColors.primaryDark,
  },
  submitBtnDisabled: {
    backgroundColor: '#9CA3AF',
  },
  submitBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
