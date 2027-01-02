import { apiClient } from './client';

export type WalletType = 'CUSTOMER' | 'PARTNER' | 'PLATFORM';
export type WalletDirection = 'CREDIT' | 'DEBIT';
export type WithdrawalStatus = 'PENDING' | 'PAID' | 'REJECTED';

export interface BankAccountInfo {
  bankCode: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
}

export interface WalletTransactionItem {
  id: string;
  walletType: WalletType;
  direction: WalletDirection;
  category: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  refType: string | null;
  refId: string | null;
  actorName: string | null;
  note: string | null;
  createdAt: string;
}

export interface WalletSummaryResponse {
  walletType: WalletType;
  availableBalance: number;
  heldBalance: number;
  bankAccount: BankAccountInfo | null;
  recentTransactions: WalletTransactionItem[];
}

export interface TopupCheckoutResponse {
  topupId: string;
  amount: number;
  provider: string;
  gatewayRef: string | null;
  checkoutUrl: string | null;
}

export interface WithdrawalItem {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  walletType: WalletType;
  amount: number;
  bankCode: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  status: WithdrawalStatus;
  transferRef: string | null;
  reviewNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export async function fetchMyWalletApi(): Promise<WalletSummaryResponse> {
  const { data } = await apiClient.get<WalletSummaryResponse>('/wallet');
  return data;
}

export async function initiateTopupApi(amount: number): Promise<TopupCheckoutResponse> {
  const { data } = await apiClient.post<TopupCheckoutResponse>('/wallet/topup', { amount });
  return data;
}

export async function completeMockTopupApi(topupId: string): Promise<WalletSummaryResponse> {
  const { data } = await apiClient.post<WalletSummaryResponse>(
    `/wallet/topup/${topupId}/mock-complete`,
  );
  return data;
}

export async function fetchMyWithdrawalsApi(): Promise<WithdrawalItem[]> {
  const { data } = await apiClient.get<WithdrawalItem[]>('/wallet/withdrawals');
  return data;
}

export async function requestWithdrawalApi(payload: {
  amount: number;
  bankCode: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}): Promise<WithdrawalItem> {
  const { data } = await apiClient.post<WithdrawalItem>('/wallet/withdrawals', payload);
  return data;
}

export async function updateBankAccountApi(payload: {
  bankCode: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}): Promise<BankAccountInfo> {
  const { data } = await apiClient.put<BankAccountInfo>('/wallet/bank-account', payload);
  return data;
}
