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
  const [role, setRole] = useState<UserRole>('customer');
  const [restoring, setRestoring] = useState(true);
  const [pendingOtp, setPendingOtp] = useState<OtpRequestResult | null>(null);

  const [currentOrder, setCurrentOrder] = useState<Order | null>(null);
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [stats, setStats] = useState<PartnerStats | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [jobs, setJobs] = useState<Offer[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const previousOffersLength = useRef(0);

  // ── Khoi dong: nap refresh token tu SecureStore ──────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await initTokens(); // nap RT tu expo-secure-store
      if (!hasStoredSession()) { setRestoring(false); return; }
      try {
        const u = await me();
        if (cancelled) return;
        setUser(u);
        setAuthed(true);
        if (u.appRole === 'P_IND' || u.appRole === 'P_STAFF' || u.appRole === 'P_SHOP') {
          setRole('mechanic');
        }
      } catch {
        // Refresh token het han -> bo qua, ve man dang nhap
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // ── Xu ly het phien: day ve man dang nhap ────────────────────────────────
  const resetAll = useCallback(() => {
    setAuthed(false);
    setUser(null);
    setRole('customer');
    setCurrentOrder(null);
    setProfile(null);
    setOffers([]);
    setJobs([]);
    setActiveOrder(null);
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
    setUser(res.user);
    setAuthed(true);
    if (res.user.appRole === 'P_IND' || res.user.appRole === 'P_STAFF' || res.user.appRole === 'P_SHOP') {
      setRole('mechanic');
    } else {
      setRole('customer');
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

  // ── Partner dashboard refresh ─────────────────────────────────────────────
  const partnerInFlight = useRef(false);
  const refreshPartner = useCallback(async () => {
    if (partnerInFlight.current) return;
    partnerInFlight.current = true;
    try {
      const d = await getPartnerDashboard();
        console.log(`[POLLING] Thợ quét đơn: Tìm thấy ${d.offers.length} đơn chờ.`);
      setProfile(d.profile);
      setOffers(d.offers);
      setJobs(d.jobs);
      setStats(d.stats);
      setPartnerError(
        d.profile.verificationStatus === 'APPROVED'
          ? null
          : d.profile.verificationStatus === 'REJECTED'
            ? 'Hồ sơ KYC chưa được duyệt. Hãy gửi lại giấy tờ hoặc liên hệ Fix&Go để được hỗ trợ.'
            : 'Hồ sơ KYC đang chờ Fix&Go duyệt (trong vòng 24 giờ). Bạn sẽ nhận được đơn sau khi được duyệt.',
      );
    } catch (e: unknown) {
      setPartnerError(e instanceof Error ? e.message : 'Khong tai duoc du lieu doi tac.');
    } finally {
      partnerInFlight.current = false;
    }
  }, []);

  // ── Poll don khach (AppState thay document.hidden) ───────────────────────
  const appStateRef = useRef<AppStateStatus>('active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appStateRef.current = state;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!authed || !currentOrder) return;
    const WATCH = ['customer_radar_searching', 'customer_tracking', 'customer_quote_review'];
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
          setCurrentOrder(prev => ordersEqual(prev, o) ? prev : o);
        }
      } catch { /* thu lai lan sau */ } finally {
        inFlight = false;
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [authed, currentOrder?.id, currentOrder?.status]);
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
    currentOrder, setCurrentOrder,
    profile, stats, offers, jobs, activeOrder, setActiveOrder, partnerError, refreshPartner,
    handlePhoneSubmit, handleVerify, handleLogout, refreshAccount,
    pendingOtp, setPendingOtp,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    authed, user, role, restoring,
    currentOrder,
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
