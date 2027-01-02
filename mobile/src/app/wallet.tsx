import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { extractApiErrorMessage } from '../api/partner';
import {
  completeMockTopupApi,
  fetchMyWalletApi,
  fetchMyWithdrawalsApi,
  initiateTopupApi,
  requestWithdrawalApi,
  type WithdrawalStatus,
} from '../api/wallet';
import { AgriColors } from '../constants/theme';
import { formatVND } from '../domain/money';
import { toast } from '../ui/feedback';
import { UI } from '../ui/tokens';

const QUICK_TOPUP_AMOUNTS = [200_000, 500_000, 1_000_000];

const CATEGORY_LABEL: Record<string, string> = {
  TOPUP: 'Nạp tiền vào ví',
  ORDER_DEPOSIT: 'Đặt cọc đơn hàng',
  ORDER_FINAL: 'Thanh toán phần còn lại',
  ORDER_REFUND: 'Hoàn tiền đơn hàng',
  EARNING_RELEASE: 'Giải ngân thu nhập bay',
  WITHDRAWAL_HOLD: 'Tạm giữ rút tiền',
  WITHDRAWAL_REFUND: 'Hoàn tiền rút bị từ chối',
};

function withdrawalStatusMeta(status: WithdrawalStatus) {
  if (status === 'PAID') return { label: 'Đã chuyển khoản', bg: '#DCFCE7', color: '#15803D' };
  if (status === 'REJECTED') return { label: 'Bị từ chối', bg: '#FEE2E2', color: '#B91C1C' };
  return { label: 'Chờ duyệt', bg: '#FEF3C7', color: '#B45309' };
}

export default function WalletScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'ledger' | 'withdrawals'>('ledger');
  const [activePanel, setActivePanel] = useState<'none' | 'topup' | 'withdraw'>('none');

  const [topupInput, setTopupInput] = useState('500000');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [bankCode, setBankCode] = useState('VCB');
  const [bankName, setBankName] = useState('Vietcombank');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');

  const walletQuery = useQuery({
    queryKey: ['my-wallet'],
    queryFn: fetchMyWalletApi,
  });

  const withdrawalsQuery = useQuery({
    queryKey: ['my-withdrawals'],
    queryFn: fetchMyWithdrawalsApi,
  });

  useEffect(() => {
    const bank = walletQuery.data?.bankAccount;
    if (!bank) return;
    if (bank.bankCode && !bankCode) setBankCode(bank.bankCode);
    if (bank.bankName && !bankName) setBankName(bank.bankName);
    if (bank.bankAccountNumber && !bankAccountNumber) setBankAccountNumber(bank.bankAccountNumber);
    if (bank.bankAccountHolder && !bankAccountHolder) setBankAccountHolder(bank.bankAccountHolder);
  }, [walletQuery.data?.bankAccount, bankCode, bankName, bankAccountNumber, bankAccountHolder]);

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['my-wallet'] }),
      queryClient.invalidateQueries({ queryKey: ['my-withdrawals'] }),
    ]);
  };

  const topupMutation = useMutation({
    mutationFn: async (amount: number) => {
      const checkout = await initiateTopupApi(amount);
      return completeMockTopupApi(checkout.topupId);
    },
    onSuccess: async () => {
      await refreshAll();
      setActivePanel('none');
      toast.success('Nạp tiền thành công', 'Số dư ví của bạn đã được cập nhật.');
    },
    onError: (err) => toast.error('Nạp tiền thất bại', extractApiErrorMessage(err)),
  });

  const withdrawMutation = useMutation({
    mutationFn: requestWithdrawalApi,
    onSuccess: async () => {
      await refreshAll();
      setActivePanel('none');
      setWithdrawAmount('');
      setActiveTab('withdrawals');
      toast.success('Đã gửi yêu cầu rút tiền', 'Quản trị viên sẽ duyệt và chuyển khoản sớm.');
    },
    onError: (err) => toast.error('Không thể tạo yêu cầu rút tiền', extractApiErrorMessage(err)),
  });

  const wallet = walletQuery.data;
  const isPartner = wallet?.walletType === 'PARTNER';

  const handleSubmitTopup = () => {
    const val = Number(topupInput.replace(/[^\d]/g, ''));
    if (!Number.isFinite(val) || val < 10_000) {
      toast.error('Số tiền không hợp lệ', 'Số tiền nạp tối thiểu là 10.000đ.');
      return;
    }
    topupMutation.mutate(val);
  };

  const handleSubmitWithdraw = () => {
    const val = Number(withdrawAmount.replace(/[^\d]/g, ''));
    if (!Number.isFinite(val) || val < 50_000) {
      toast.error('Số tiền không hợp lệ', 'Số tiền rút tối thiểu là 50.000đ.');
      return;
    }
    if (!bankName.trim() || !bankAccountNumber.trim() || !bankAccountHolder.trim()) {
      toast.error('Thiếu thông tin ngân hàng', 'Vui lòng điền đủ tên ngân hàng, số tài khoản và tên chủ tài khoản.');
      return;
    }
    withdrawMutation.mutate({
      amount: val,
      bankCode: bankCode.trim() || bankName.trim().slice(0, 10).toUpperCase(),
      bankName: bankName.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      bankAccountHolder: bankAccountHolder.trim(),
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={UI.color.text} />
        </Pressable>
        <Text style={styles.topBarTitle}>{isPartner ? 'Ví Phi công' : 'Ví Khách hàng'}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={walletQuery.isRefetching || withdrawalsQuery.isRefetching}
            onRefresh={() => void refreshAll()}
            tintColor={AgriColors.primary}
          />
        }
      >
        {/* Balance Card */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Số dư khả dụng</Text>
          <Text style={styles.balanceValue}>
            {formatVND(wallet?.availableBalance ?? 0)}
          </Text>

          {isPartner ? (
            <View style={styles.heldRow}>
              <Ionicons name="time-outline" size={16} color="#CCFBF1" />
              <Text style={styles.heldText}>
                Đang chờ đối soát: {formatVND(wallet?.heldBalance ?? 0)}
              </Text>
            </View>
          ) : null}

          <View style={styles.actionRow}>
            {!isPartner ? (
              <Pressable
                onPress={() => setActivePanel((p) => (p === 'topup' ? 'none' : 'topup'))}
                style={styles.actionBtnLight}
              >
                <Ionicons name="add-circle-outline" size={18} color={AgriColors.primary} />
                <Text style={styles.actionBtnLightText}>Nạp tiền</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setActivePanel((p) => (p === 'withdraw' ? 'none' : 'withdraw'))}
              style={styles.actionBtnOutline}
            >
              <Ionicons name="arrow-up-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.actionBtnOutlineText}>Rút tiền</Text>
            </Pressable>
          </View>
        </View>

        {/* Top-up form */}
        {activePanel === 'topup' ? (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Nạp tiền vào ví</Text>
            <View style={styles.quickRow}>
              {QUICK_TOPUP_AMOUNTS.map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => setTopupInput(String(amt))}
                  style={[
                    styles.quickChip,
                    topupInput === String(amt) && styles.quickChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickChipText,
                      topupInput === String(amt) && styles.quickChipTextActive,
                    ]}
                  >
                    {formatVND(amt)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Nhập số tiền (VND)"
              keyboardType="number-pad"
              value={topupInput}
              onChangeText={setTopupInput}
            />
            <Pressable
              disabled={topupMutation.isPending}
              onPress={handleSubmitTopup}
              style={styles.primaryBtn}
            >
              {topupMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Xác nhận nạp tiền</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {/* Withdrawal form */}
        {activePanel === 'withdraw' ? (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Tạo yêu cầu rút tiền (tối thiểu 50.000đ)</Text>
            <TextInput
              style={styles.input}
              placeholder="Số tiền muốn rút (VND)"
              keyboardType="number-pad"
              value={withdrawAmount}
              onChangeText={setWithdrawAmount}
            />
            <TextInput
              style={styles.input}
              placeholder="Tên ngân hàng (VD: Vietcombank, Techcombank)"
              value={bankName}
              onChangeText={setBankName}
            />
            <TextInput
              style={styles.input}
              placeholder="Mã ngân hàng (VD: VCB, TCB, MB)"
              autoCapitalize="characters"
              value={bankCode}
              onChangeText={setBankCode}
            />
            <TextInput
              style={styles.input}
              placeholder="Số tài khoản ngân hàng"
              keyboardType="number-pad"
              value={bankAccountNumber}
              onChangeText={setBankAccountNumber}
            />
            <TextInput
              style={styles.input}
              placeholder="Tên chủ tài khoản (VIẾT HOA)"
              autoCapitalize="characters"
              value={bankAccountHolder}
              onChangeText={setBankAccountHolder}
            />
            <Pressable
              disabled={withdrawMutation.isPending}
              onPress={handleSubmitWithdraw}
              style={styles.primaryBtn}
            >
              {withdrawMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Gửi yêu cầu rút tiền</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {/* Segment Tabs */}
        <View style={styles.tabRow}>
          <Pressable
            onPress={() => setActiveTab('ledger')}
            style={[styles.tabBtn, activeTab === 'ledger' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, activeTab === 'ledger' && styles.tabTextActive]}>
              Lịch sử giao dịch
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('withdrawals')}
            style={[styles.tabBtn, activeTab === 'withdrawals' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, activeTab === 'withdrawals' && styles.tabTextActive]}>
              Yêu cầu rút tiền ({withdrawalsQuery.data?.length ?? 0})
            </Text>
          </Pressable>
        </View>

        {activeTab === 'ledger' ? (
          <View style={styles.listWrap}>
            {(wallet?.recentTransactions ?? []).length === 0 ? (
              <Text style={styles.emptyText}>Chưa có giao dịch ví nào.</Text>
            ) : (
              (wallet?.recentTransactions ?? []).map((tx) => {
                const isCredit = tx.direction === 'CREDIT';
                return (
                  <View key={tx.id} style={styles.txCard}>
                    <View style={styles.txHeader}>
                      <Text style={styles.txTitle}>
                        {CATEGORY_LABEL[tx.category] ?? tx.category}
                      </Text>
                      <Text style={[styles.txAmount, isCredit ? styles.credit : styles.debit]}>
                        {isCredit ? '+' : '-'}
                        {formatVND(tx.amount)}
                      </Text>
                    </View>
                    {tx.note ? <Text style={styles.txNote}>{tx.note}</Text> : null}
                    <View style={styles.txFooter}>
                      <Text style={styles.txMeta}>
                        Số dư sau GD: {formatVND(tx.balanceAfter)}
                      </Text>
                      <Text style={styles.txMeta}>
                        {new Date(tx.createdAt).toLocaleString('vi-VN')}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : (
          <View style={styles.listWrap}>
            {(withdrawalsQuery.data ?? []).length === 0 ? (
              <Text style={styles.emptyText}>Chưa có yêu cầu rút tiền nào.</Text>
            ) : (
              (withdrawalsQuery.data ?? []).map((w) => {
                const meta = withdrawalStatusMeta(w.status);
                return (
                  <View key={w.id} style={styles.txCard}>
                    <View style={styles.txHeader}>
                      <Text style={styles.txTitle}>{formatVND(w.amount)}</Text>
                      <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                        <Text style={[styles.badgeText, { color: meta.color }]}>
                          {meta.label}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.txNote}>
                      {w.bankName} • {w.bankAccountNumber} • {w.bankAccountHolder}
                    </Text>
                    {w.transferRef ? (
                      <Text style={styles.txMeta}>Mã GD: {w.transferRef}</Text>
                    ) : null}
                    {w.reviewNote ? (
                      <Text style={styles.txMeta}>Ghi chú: {w.reviewNote}</Text>
                    ) : null}
                    <Text style={styles.txMeta}>
                      {new Date(w.createdAt).toLocaleString('vi-VN')}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F6F8' },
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
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topBarTitle: { fontSize: 17, fontWeight: '700', color: '#111827' },
  scrollContent: { padding: 16, gap: 14, paddingBottom: 36 },
  balanceCard: {
    backgroundColor: AgriColors.primary,
    borderRadius: 18,
    padding: 18,
    gap: 8,
  },
  balanceLabel: { fontSize: 13, color: '#CCFBF1', fontWeight: '600' },
  balanceValue: { fontSize: 28, fontWeight: '800', color: '#FFFFFF' },
  heldRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heldText: { fontSize: 13, color: '#E6FFFA', fontWeight: '500' },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  actionBtnLight: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnLightText: { fontSize: 14, fontWeight: '700', color: AgriColors.primary },
  actionBtnOutline: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1.2,
    borderColor: 'rgba(255,255,255,0.65)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnOutlineText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 10,
  },
  formTitle: { fontSize: 15, fontWeight: '700', color: '#111827' },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
  },
  quickChipActive: { borderColor: AgriColors.primary, backgroundColor: '#F0FDFA' },
  quickChipText: { fontSize: 12, fontWeight: '600', color: '#374151' },
  quickChipTextActive: { color: AgriColors.primary, fontWeight: '700' },
  input: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#111827',
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 12,
    padding: 4,
  },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#FFFFFF' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#4B5563' },
  tabTextActive: { color: '#111827', fontWeight: '700' },
  listWrap: { gap: 10 },
  emptyText: { textAlign: 'center', color: '#6B7280', paddingVertical: 32, fontSize: 14 },
  txCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 13,
    gap: 5,
  },
  txHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  txTitle: { fontSize: 14, fontWeight: '700', color: '#111827', flex: 1 },
  txAmount: { fontSize: 15, fontWeight: '800' },
  credit: { color: '#15803D' },
  debit: { color: '#DC2626' },
  txNote: { fontSize: 13, color: '#374151', lineHeight: 18 },
  txFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  txMeta: { fontSize: 11, color: '#6B7280' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
