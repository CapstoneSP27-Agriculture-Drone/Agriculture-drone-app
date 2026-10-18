/**
 * AuthContext — quan ly trang thai dang nhap toan app.
 * Thay the logic Auth trong App.tsx (web) bang React Context chuan cho Native.
 *
 * Thay the:
 *   - localStorage     => expo-secure-store (qua initTokens trong api/client.ts)
 *   - window.location  => expo-router (router.replace)
 *   - navigator.userAgent => expo-device (trong api/auth.ts)
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import Toast from 'react-native-toast-message';

import { initTokens, hasStoredSession, setOnUnauthorized } from '../api/client';
import {
  AppRole,
  AuthUser,
  UpdateProfileInput,
  OtpRequestResult,
  VerifyOtpResult,
  requestOtp,
  verifyOtp,
  me,
  updateProfile as updateUserProfileRequest,
  logout,
} from '../api/auth';
import {
  Order,
  getOrder,
  getOrderStatus,
  listMyOrders,
  cancelOrder,
  confirmOrder,
  createOrder,
  CreateOrderInput,
} from '../api/orders';
import {
  Offer,
  PartnerProfile,
  PartnerStats,
  getPartnerDashboard,
  getPartnerMe,
  updatePresence,
  acceptOffer,
  declineOffer,
} from '../api/partner';
import { listMyInvitations } from '../api/invitations';
import { isTerminal } from '../domain/status';

// ── Types ─────────────────────────────────────────────────────────────────
export type EntryDestination = 'customer' | 'mechanic' | 'shop' | 'staff' | 'register';
export type UserRole = 'customer' | 'mechanic';

interface AuthContextValue {
  // State
  authed: boolean;
  user: AuthUser | null;
  role: UserRole;
  restoring: boolean;
  updateUserProfile: (profile: UpdateProfileInput) => Promise<AuthUser>;
  // Order state (khach)
  currentOrder: Order | null;
  setCurrentOrder: (o: Order | null) => void;
  isCheckingActiveOrder: boolean;
  refreshCustomerOrder: (explicitUserId?: string) => Promise<Order | null>;
  // Partner state (tho)
  profile: PartnerProfile | null;
  stats: PartnerStats | null;
  offers: Offer[];
  jobs: Offer[];
  activeOrder: Order | null;
  setActiveOrder: (o: Order | null) => void;
  partnerError: string | null;
  refreshPartner: () => Promise<void>;
  // Auth actions
  handlePhoneSubmit: (phone: string) => Promise<OtpRequestResult>;
  handleVerify: (otpId: string, code: string, dest: EntryDestination) => Promise<void>;
  handleLogout: () => Promise<void>;
  /** Sau khi vao/roi tiem: vai tro tai khoan da doi -> tai lai va chuyen sang dung app. */
  refreshAccount: () => Promise<void>;
  pendingOtp: OtpRequestResult | null;
  setPendingOtp: (v: OtpRequestResult | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const POLL_MS = 4000;
const DASHBOARD_POLL_MS = 3000;

// ── Local Cache (expo-secure-store) cho Active Order ──────────────────────
const LAST_USER_ID_KEY = 'fixgo_last_user_id';
const activeOrderCacheKey = (userId: string) => `fixgo_active_order_${userId}`;
const partnerActiveOrderCacheKey = (userId: string) => `fixgo_partner_active_order_${userId}`;

/** Các trạng thái đơn đang được Thợ thực hiện (đã nhận đơn và chưa kết thúc). */
export function isPartnerOrderActive(status?: Order['status'] | null): boolean {
  return Boolean(
    status &&
      !isTerminal(status) &&
      status !== 'PENDING_CONFIRMATION' &&
      status !== 'REQUESTED',
  );
}

async function saveCachedActiveOrder(userId: string | null | undefined, order: Order | null): Promise<void> {
  if (!userId) return;
  const key = activeOrderCacheKey(userId);
  try {
    if (!order || isTerminal(order.status)) {
      await SecureStore.deleteItemAsync(key);
    } else {
      // Lược bỏ mảng history để dữ liệu gọn nhẹ (< 2KB) tương thích tuyệt đối với SecureStore
      const compact: Order = { ...order, history: [] };
      await SecureStore.setItemAsync(key, JSON.stringify(compact));
    }
  } catch {
    // Bỏ qua nếu thiết bị/môi trường không hỗ trợ SecureStore
  }
}

async function loadCachedActiveOrder(userId: string | null | undefined): Promise<Order | null> {
  if (!userId) return null;
  const key = activeOrderCacheKey(userId);
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Order;
    if (parsed && parsed.id && parsed.status && !isTerminal(parsed.status)) {
      return parsed;
    }
    await SecureStore.deleteItemAsync(key);
    return null;
  } catch {
    return null;
  }
}

async function saveCachedPartnerActiveOrder(userId: string | null | undefined, order: Order | null): Promise<void> {
  if (!userId) return;
  const key = partnerActiveOrderCacheKey(userId);
  try {
    if (!order || !isPartnerOrderActive(order.status)) {
      await SecureStore.deleteItemAsync(key);
    } else {
      const compact: Order = { ...order, history: [] };
      await SecureStore.setItemAsync(key, JSON.stringify(compact));
    }
  } catch {
    // Bỏ qua nếu thiết bị/môi trường không hỗ trợ SecureStore
  }
}

async function loadCachedPartnerActiveOrder(userId: string | null | undefined): Promise<Order | null> {
  if (!userId) return null;
  const key = partnerActiveOrderCacheKey(userId);
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Order;
    if (parsed && parsed.id && isPartnerOrderActive(parsed.status)) {
      return parsed;
    }
    await SecureStore.deleteItemAsync(key);
    return null;
  } catch {
    return null;
  }
}

function orderToJobOffer(order: Order, existing?: Offer): Offer {
  return {
    assignmentId: existing?.assignmentId ?? `job_${order.id}`,
    orderId: order.id,
    orderCode: order.orderCode,
    orderStatus: order.status,
    serviceId: order.serviceId,
    serviceName: order.serviceName,
    addressText: order.addressText,
    note: order.note ?? null,
    lat: order.lat,
    lng: order.lng,
    callOutFee: order.callOutFee,
    contactName: order.contactName ?? null,
    offeredAt: existing?.offeredAt ?? order.createdAt,
    expiresAt: existing?.expiresAt ?? null,
    roundNo: existing?.roundNo ?? 1,
    photoUrls: order.photoUrls ?? existing?.photoUrls ?? [],
  };
}

/**
 * So sánh nội dung Order để tránh setCurrentOrder không cần thiết → ngăn re-render bão hòa.
 * Polling mỗi 4s chỉ trigger re-render khi status, vị trí thợ (lat/lng) hoặc quote thực sự thay đổi.
 */
function ordersEqual(a: Order | null, b: Order | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.status === b.status &&
    a.partner?.id === b.partner?.id &&
    a.partner?.lat === b.partner?.lat &&
    a.partner?.lng === b.partner?.lng &&
    a.payment?.status === b.payment?.status &&
    JSON.stringify(a.quote) === JSON.stringify(b.quote)
  );
}

export function isAdminAccount(user?: AuthUser | null, role?: string | null): boolean {
  if (role === 'ADMIN' || user?.role === 'ADMIN' || user?.appRole === 'ADMIN') return true;
  const digits = (user?.phone ?? '').replace(/\D/g, '');
  return digits.endsWith('853907917') || digits.endsWith('904520972');
}

function routeForRole(appRole: AppRole, dest: EntryDestination, user?: AuthUser | null): string {
  if (isAdminAccount(user, appRole)) {
    return '/(mechanic)/admin-kyc';
  }
  switch (appRole) {
    case 'CUSTOMER':
      return dest === 'register' || dest !== 'customer'
        ? '/(mechanic)/register'
        : '/(customer)/';
    case 'P_SHOP':
      return '/(mechanic)/shop';
    case 'P_IND':
    case 'P_STAFF':
      return '/(mechanic)/dashboard';
    case 'ADMIN':
      return '/(mechanic)/admin-kyc';
    default:
      return '/(customer)/';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const userIdRef = useRef<string | null>(null);
  const [role, setRole] = useState<UserRole>('customer');
  const [restoring, setRestoring] = useState(true);
  const [pendingOtp, setPendingOtp] = useState<OtpRequestResult | null>(null);

  const [currentOrder, setCurrentOrderState] = useState<Order | null>(null);
  const [isCheckingActiveOrder, setIsCheckingActiveOrder] = useState<boolean>(true);
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [stats, setStats] = useState<PartnerStats | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [jobs, setJobs] = useState<Offer[]>([]);
  const [activeOrder, setActiveOrderState] = useState<Order | null>(null);
  const activeOrderRef = useRef<Order | null>(null);
  const partnerMutationSeqRef = useRef(0);
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const previousOffersLength = useRef(0);

  // Wrapper cho setCurrentOrder (Khách hàng): tự động đồng bộ xuống SecureStore (fixgo_active_order_${userId})
  const applyCurrentOrder = useCallback(
    (updater: Order | null | ((prev: Order | null) => Order | null), explicitUserId?: string | null) => {
      setCurrentOrderState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const targetUid = explicitUserId ?? userIdRef.current;
        if (targetUid) {
          void saveCachedActiveOrder(targetUid, next);
        }
        return next;
      });
    },
    [],
  );

  const setCurrentOrder = useCallback(
    (o: Order | null) => {
      applyCurrentOrder(o);
    },
    [applyCurrentOrder],
  );

  // Wrapper cho setActiveOrder (Thợ): lưu xuống SecureStore (fixgo_partner_active_order_${userId}),
  // tăng bộ đếm partnerMutationSeqRef để chặn mọi request polling cũ (in-flight) ghi đè null lên đơn vừa nhận,
  // đồng thời cập nhật tức thì mảng offers/jobs trong Store.
  const applyActiveOrder = useCallback(
    (
      updater: Order | null | ((prev: Order | null) => Order | null),
      options?: { bumpSeq?: boolean; explicitUserId?: string | null },
    ) => {
      const bumpSeq = options?.bumpSeq ?? true;
      if (bumpSeq) {
        partnerMutationSeqRef.current += 1;
      }
      setActiveOrderState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        activeOrderRef.current = next;
        const targetUid = options?.explicitUserId ?? userIdRef.current;
        if (targetUid) {
          void saveCachedPartnerActiveOrder(targetUid, next);
        }
        if (bumpSeq) {
          if (next && isPartnerOrderActive(next.status)) {
            setOffers((prevOffers) => prevOffers.filter((o) => o.orderId !== next.id));
            setJobs((prevJobs) => {
              const existing = prevJobs.find((j) => j.orderId === next.id);
              const updatedJob = orderToJobOffer(next, existing);
              const others = prevJobs.filter((j) => j.orderId !== next.id);
              return [updatedJob, ...others];
            });
          } else if (next === null) {
            setJobs((prevJobs) =>
              prev ? prevJobs.filter((j) => j.orderId !== prev.id) : prevJobs,
            );
          }
        }
        return next;
      });
    },
    [],
  );

  const setActiveOrder = useCallback(
    (o: Order | null) => {
      applyActiveOrder(o, { bumpSeq: true });
    },
    [applyActiveOrder],
  );

  // ── Customer active order refresh (cold start, Home focus, AppState active) ─
  const customerOrderPromiseRef = useRef<Promise<Order | null> | null>(null);
  const refreshCustomerOrder = useCallback(
    async (explicitUserId?: string): Promise<Order | null> => {
      if (customerOrderPromiseRef.current) {
        return customerOrderPromiseRef.current;
      }
      const task = (async (): Promise<Order | null> => {
        try {
          const raw = await listMyOrders();
          const orders: Order[] = Array.isArray(raw)
            ? raw
            : Array.isArray((raw as unknown as { content?: Order[] })?.content)
              ? (raw as unknown as { content: Order[] }).content
              : Array.isArray((raw as unknown as { data?: Order[] })?.data)
                ? (raw as unknown as { data: Order[] }).data
                : [];
          const active = orders.find((o) => o && o.status && !isTerminal(o.status));
          if (active) {
            let full = active;
            try {
              full = await getOrder(active.id);
            } catch {
              // Giữ bản tóm tắt nếu getOrder chi tiết tạm lỗi mạng
            }
            applyCurrentOrder((prev) => (ordersEqual(prev, full) ? prev : full), explicitUserId);
            return full;
          }
          // Server xác nhận không còn đơn active -> xóa khỏi RAM & xóa cache trong SecureStore
          const targetUid = explicitUserId ?? userIdRef.current;
          if (targetUid) {
            void saveCachedActiveOrder(targetUid, null);
          }
          setCurrentOrderState((prev) => {
            if (!prev) return null;
            return prev.status === 'COMPLETED' ? prev : null;
          });
          return null;
        } catch {
          return null;
        } finally {
          setIsCheckingActiveOrder(false);
          customerOrderPromiseRef.current = null;
        }
      })();

      customerOrderPromiseRef.current = task;
      return task;
    },
    [applyCurrentOrder],
  );

  // ── Partner dashboard refresh ─────────────────────────────────────────────
  const partnerInFlight = useRef(false);
  const partnerPendingRerun = useRef(false);
  const refreshPartner = useCallback(async () => {
    if (partnerInFlight.current) {
      partnerPendingRerun.current = true;
      return;
    }
    partnerInFlight.current = true;
    const seqAtStart = partnerMutationSeqRef.current;
    try {
      const d = await getPartnerDashboard();
      console.log(`[POLLING] Thợ quét đơn: Tìm thấy ${d.offers.length} đơn chờ, ${d.jobs.length} đơn đang làm.`);
      setProfile(d.profile);
      setStats(d.stats);
      setPartnerError(
        d.profile.verificationStatus === 'APPROVED'
          ? null
          : d.profile.verificationStatus === 'REJECTED'
            ? 'Hồ sơ KYC chưa được duyệt. Hãy gửi lại giấy tờ hoặc liên hệ Fix&Go để được hỗ trợ.'
            : 'Hồ sơ KYC đang chờ Fix&Go duyệt (trong vòng 24 giờ). Bạn sẽ nhận được đơn sau khi được duyệt.',
      );

      // Nếu trong lúc request getPartnerDashboard() đang bay trên mạng mà Thợ vừa bấm Nhận đơn
      // (hoặc cập nhật trạng thái đơn làm tăng partnerMutationSeqRef), TUYỆT ĐỐI KHÔNG cho phép
      // dữ liệu cũ từ request này ghi đè làm mất activeOrder vừa nhận!
      if (partnerMutationSeqRef.current !== seqAtStart) {
        const current = activeOrderRef.current;
        if (current && isPartnerOrderActive(current.status)) {
          setOffers(d.offers.filter((o) => o.orderId !== current.id));
          setJobs((prevJobs) => {
            const existing = d.jobs.find((j) => j.orderId === current.id) ?? prevJobs.find((j) => j.orderId === current.id);
            const updatedJob = orderToJobOffer(current, existing);
            const others = d.jobs.filter((j) => j.orderId !== current.id);
            return [updatedJob, ...others];
          });
        }
        return;
      }

      const activeJobsFromServer = d.jobs.filter((j) => isPartnerOrderActive(j.orderStatus));
      if (activeJobsFromServer.length > 0) {
        setOffers(d.offers);
        setJobs(activeJobsFromServer);
        const primaryJob = activeJobsFromServer[0];
        const current = activeOrderRef.current;
        if (!current || current.id !== primaryJob.orderId || current.status !== primaryJob.orderStatus) {
          try {
            const full = await getOrder(primaryJob.orderId);
            if (partnerMutationSeqRef.current === seqAtStart && isPartnerOrderActive(full.status)) {
              applyActiveOrder((cur) => (ordersEqual(cur, full) ? cur : full), { bumpSeq: false });
            }
          } catch {
            // Giữ nguyên activeOrder hiện có nếu getOrder chi tiết tạm lỗi mạng
          }
        }
      } else {
        // d.jobs trả về rỗng: kiểm tra xem trong Store có đang giữ một activeOrder hợp lệ không.
        // Nếu có, xác minh trực tiếp qua getOrder(current.id) trước khi xóa để chống trường hợp
        // replica/transaction độ trễ khiến /partner/dashboard chưa kịp thấy đơn vừa nhận.
        const current = activeOrderRef.current;
        if (current && isPartnerOrderActive(current.status)) {
          try {
            const verified = await getOrder(current.id);
            if (partnerMutationSeqRef.current !== seqAtStart) return;
            if (isPartnerOrderActive(verified.status)) {
              applyActiveOrder((cur) => (ordersEqual(cur, verified) ? cur : verified), { bumpSeq: false });
              setOffers(d.offers.filter((o) => o.orderId !== verified.id));
              setJobs([orderToJobOffer(verified)]);
              return;
            }
          } catch (err: any) {
            // Nếu chỉ là lỗi mạng tạm thời (không phải 404/403), giữ nguyên đơn hiện tại
            if (err?.status !== 404 && err?.status !== 403) {
              return;
            }
          }
        }
        setOffers(d.offers);
        setJobs([]);
        applyActiveOrder(null, { bumpSeq: false });
      }
    } catch (e: unknown) {
      setPartnerError(e instanceof Error ? e.message : 'Khong tai duoc du lieu doi tac.');
    } finally {
      partnerInFlight.current = false;
      if (partnerPendingRerun.current) {
        partnerPendingRerun.current = false;
        void refreshPartner();
      }
    }
  }, [applyActiveOrder]);

  // ── Khoi dong: Hydrate tuc thi tu SecureStore + nap phien & dong bo ngam ─
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Lớp 1: Đọc ngay lập tức activeOrder từ bộ nhớ máy trước khi gọi mạng
      try {
        const lastUid = await SecureStore.getItemAsync(LAST_USER_ID_KEY);
        if (lastUid && !cancelled) {
          userIdRef.current = lastUid;
          const [cachedCustomerOrder, cachedPartnerOrder] = await Promise.all([
            loadCachedActiveOrder(lastUid),
            loadCachedPartnerActiveOrder(lastUid),
          ]);
          if (cachedCustomerOrder && !cancelled) {
            setCurrentOrderState(cachedCustomerOrder);
          }
          if (cachedPartnerOrder && !cancelled) {
            activeOrderRef.current = cachedPartnerOrder;
            setActiveOrderState(cachedPartnerOrder);
            setJobs([orderToJobOffer(cachedPartnerOrder)]);
          }
        }
      } catch {
        // Bỏ qua lỗi đọc cache
      }

      await initTokens(); // nap RT tu expo-secure-store
      if (!hasStoredSession()) {
        if (!cancelled) {
          setCurrentOrderState(null);
          activeOrderRef.current = null;
          setActiveOrderState(null);
          setIsCheckingActiveOrder(false);
          setRestoring(false);
        }
        return;
      }
      try {
        const u = await me();
        if (cancelled) return;
        userIdRef.current = u.id;
        await SecureStore.setItemAsync(LAST_USER_ID_KEY, u.id).catch(() => {});
        setUser(u);
        setAuthed(true);
        const isPartner = u.appRole === 'P_IND' || u.appRole === 'P_STAFF' || u.appRole === 'P_SHOP';
        if (isPartner) {
          setRole('mechanic');
          setCurrentOrderState(null);
          setIsCheckingActiveOrder(false);
          const cachedPartnerOrder = await loadCachedPartnerActiveOrder(u.id);
          if (!cancelled && cachedPartnerOrder) {
            activeOrderRef.current = cachedPartnerOrder;
            setActiveOrderState((prev) => prev ?? cachedPartnerOrder);
            setJobs((prev) => (prev.length > 0 ? prev : [orderToJobOffer(cachedPartnerOrder)]));
          }
          void refreshPartner();
        } else if (isAdminAccount(u)) {
          setIsCheckingActiveOrder(false);
        } else {
          // Hydrate ngay cache theo đúng u.id rồi đồng bộ ngầm với Server
          const cachedOrder = await loadCachedActiveOrder(u.id);
          if (!cancelled && cachedOrder) {
            setCurrentOrderState((prev) => prev ?? cachedOrder);
          }
          setIsCheckingActiveOrder(true);
          void refreshCustomerOrder(u.id);
        }
      } catch {
        // Refresh token het han -> bo qua, ve man dang nhap
        if (!cancelled) {
          setCurrentOrderState(null);
          activeOrderRef.current = null;
          setActiveOrderState(null);
          setIsCheckingActiveOrder(false);
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => { cancelled = true; };
  }, [refreshCustomerOrder, refreshPartner]);

  // ── Xu ly het phien: day ve man dang nhap ────────────────────────────────
  const resetAll = useCallback(() => {
    const prevUid = userIdRef.current;
    if (prevUid) {
      void saveCachedActiveOrder(prevUid, null);
      void saveCachedPartnerActiveOrder(prevUid, null);
    }
    void SecureStore.deleteItemAsync(LAST_USER_ID_KEY).catch(() => {});
    userIdRef.current = null;
    activeOrderRef.current = null;
    partnerMutationSeqRef.current += 1;
    setAuthed(false);
    setUser(null);
    setRole('customer');
    setCurrentOrderState(null);
    setIsCheckingActiveOrder(false);
    setProfile(null);
    setOffers([]);
    setJobs([]);
    setActiveOrderState(null);
    router.replace({ pathname: '/(auth)/phone', params: { dest: 'customer' } });
  }, []);

  useEffect(() => {
    setOnUnauthorized(resetAll);
  }, [resetAll]);

  // ── Auth actions ─────────────────────────────────────────────────────────
  const handlePhoneSubmit = async (phone: string): Promise<OtpRequestResult> => {
    return requestOtp(phone);
  };

  const handleVerify = async (
    otpId: string,
    code: string,
    dest: EntryDestination,
  ): Promise<void> => {
    const res: VerifyOtpResult = await verifyOtp(otpId, code);
    userIdRef.current = res.user.id;
    await SecureStore.setItemAsync(LAST_USER_ID_KEY, res.user.id).catch(() => {});
    setUser(res.user);
    setAuthed(true);
    const isPartner = res.user.appRole === 'P_IND' || res.user.appRole === 'P_STAFF' || res.user.appRole === 'P_SHOP';
    if (isPartner) {
      setRole('mechanic');
      setIsCheckingActiveOrder(false);
      const cachedPartnerOrder = await loadCachedPartnerActiveOrder(res.user.id);
      if (cachedPartnerOrder) {
        activeOrderRef.current = cachedPartnerOrder;
        setActiveOrderState(cachedPartnerOrder);
        setJobs([orderToJobOffer(cachedPartnerOrder)]);
      }
      void refreshPartner();
    } else {
      setRole('customer');
      if (!isAdminAccount(res.user, res.role)) {
        const cachedOrder = await loadCachedActiveOrder(res.user.id);
        if (cachedOrder) {
          setCurrentOrderState(cachedOrder);
        }
        setIsCheckingActiveOrder(true);
        void refreshCustomerOrder(res.user.id);
      } else {
        setIsCheckingActiveOrder(false);
      }
    }
    const targetRoute = routeForRole(res.user?.appRole ?? res.role, dest, res.user);
    router.replace(targetRoute as Parameters<typeof router.replace>[0]);
    if (!isAdminAccount(res.user, res.role)) {
      // Loi moi vao tiem gui toi SDT nay: nhac vao Ho so de tra loi (khong chan dang nhap neu loi).
      listMyInvitations()
        .then((l) => { if (l.length > 0) Toast.show({ type: 'info', text1: 'Bạn có lời mời vào tiệm', text2: 'Mở Hồ sơ để tham gia hoặc từ chối.' }); })
        .catch(() => {});
    }
  };

  const refreshAccount = useCallback(async (): Promise<void> => {
    try {
      const u = await me();
      userIdRef.current = u.id;
      setUser(u);
      const partner = u.appRole === 'P_IND' || u.appRole === 'P_STAFF' || u.appRole === 'P_SHOP';
      setRole(partner ? 'mechanic' : 'customer');
      router.replace(routeForRole(u.appRole, partner ? 'mechanic' : 'customer', u) as Parameters<typeof router.replace>[0]);
    } catch {
      /* giu nguyen man hinh; lan poll/dang nhap sau se dong bo lai */
    }
  }, []);

  const handleLogout = async (): Promise<void> => {
    await logout().catch(() => {});
    resetAll();
  };

  const updateUserProfile = async (profile: UpdateProfileInput): Promise<AuthUser> => {
    const updated = await updateUserProfileRequest(profile);
    setUser(updated);
    return updated;
  };

  // ── Poll don khach & dong bo khi AppState quay lai 'active' ──────────────
  const appStateRef = useRef<AppStateStatus>('active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const prev = appStateRef.current;
      appStateRef.current = state;
      if (prev !== 'active' && state === 'active' && authed) {
        if (role === 'mechanic') {
          void refreshPartner();
        } else if (!isAdminAccount(user)) {
          void refreshCustomerOrder();
        }
      }
    });
    return () => sub.remove();
  }, [authed, role, user, refreshPartner, refreshCustomerOrder]);

  useEffect(() => {
    if (!authed || !currentOrder) return;
    // Poll se duoc kich hoat tu man hinh tuong ung; context chi giu state
    let inFlight = false;
    const id = setInterval(async () => {
      if (appStateRef.current !== 'active') return;
      if (inFlight) return;
      inFlight = true;
      try {
        const status = (await getOrderStatus(currentOrder.id)).status;
        // Khi trạng thái thay đổi HOẶC khi thợ đang di chuyển (ASSIGNED), tải Order đầy đủ
        // để cập nhật tọa độ di chuyển của thợ (partner.lat, partner.lng) trên bản đồ.
        if (status !== currentOrder.status || status === 'ASSIGNED') {
          const o = await getOrder(currentOrder.id);
          // ✅ FIX: Chỉ cập nhật nếu data thực sự thay đổi → tránh re-render bão hòa
          // gây Gesture Responder bị dropped khi khách đang nhấn nút
          applyCurrentOrder((prev) => (ordersEqual(prev, o) ? prev : o));
        }
      } catch (err: any) {
        if (err?.status === 404) {
          applyCurrentOrder(null);
        }
      } finally {
        inFlight = false;
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [authed, currentOrder?.id, currentOrder?.status, applyCurrentOrder]);
    useEffect(() => {
        // Chỉ xử lý nếu là tài khoản thợ và có đơn mới
        if (role === 'mechanic' && offers.length > previousOffersLength.current) {
            // 1. Hiển thị thông báo bật lên trên đỉnh màn hình (Toast)
            Toast.show({
                type: 'info',
                text1: '🚨 CÓ ĐƠN CỨU HỘ MỚI!',
                text2: 'Chạm vào danh sách để xem chi tiết và nhận đơn.',
                visibilityTime: 6000, // Hiện trong 6 giây
            });

            // 2. TÙY CHỌN: Nếu bạn muốn ép thợ chuyển sang hẳn màn hình chi tiết đơn
            // (Bỏ comment dòng dưới nếu bạn đã tạo màn hình chi tiết offer)
            // router.push({ pathname: '/(mechanic)/offer-detail', params: { offerId: offers[0].id } });
        }

        // Lưu lại số lượng đơn hiện tại để so sánh cho nhịp sau
        previousOffersLength.current = offers.length;
    }, [offers, role]);
  // ✅ FIX: useMemo ngăn AuthContext.Provider phát ra value reference mới sau mỗi lần
  // AuthProvider re-render (ví dụ do state ngoài). Consumer chỉ re-render khi state
  // liên quan thực sự thay đổi → loại bỏ nguồn gốc gây đơ nút sau vài chục giây.
  const value = useMemo<AuthContextValue>(() => ({
    authed, user, role, restoring,
    updateUserProfile,
    currentOrder, setCurrentOrder, isCheckingActiveOrder, refreshCustomerOrder,
    profile, stats, offers, jobs, activeOrder, setActiveOrder, partnerError, refreshPartner,
    handlePhoneSubmit, handleVerify, handleLogout, refreshAccount,
    pendingOtp, setPendingOtp,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    authed, user, role, restoring,
    currentOrder, isCheckingActiveOrder, refreshCustomerOrder,
    profile, stats, offers, jobs, activeOrder,
    partnerError,
    pendingOtp,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
