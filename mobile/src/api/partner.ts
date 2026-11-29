// App Đối tác — hồ sơ, KYC, lời mời (broadcast), thực hiện đơn. Khớp BE docs/api.md.
import { api } from './client';
import { Order, Quote } from './orders';
import { OrderStatus } from '../domain/status';

export interface PartnerProfile {
  userId: string;
  fullName: string | null;
  phone: string | null;
  partnerType: 'INDIVIDUAL' | 'SHOP' | 'SHOP_STAFF';
  shopName?: string | null;
  verificationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  availability: 'ONLINE' | 'BUSY' | 'OFFLINE';
  serviceCodes: string[];
  /** Giay to KYC da nop (loai + trang thai doi chieu); khong co anh. */
  documents?: { id: string; documentType: string; reviewStatus: string }[];
}
export interface RegisterPartnerInput {
  fullName: string;
  partnerType: 'INDIVIDUAL' | 'SHOP';
  shopName?: string;
  serviceCodes: string[];
  documents: { documentType: 'ID_FRONT' | 'ID_BACK' | 'SELFIE' | 'LICENSE' | 'OTHER'; storageKey: string }[];
}
export interface Offer {
  assignmentId: string;
  orderId: string;
  orderCode: string;
  orderStatus: OrderStatus;
  serviceId: string;
  serviceName: string;
  addressText: string;
  note?: string | null;
  lat: number;
  lng: number;
  callOutFee: number;
  contactName?: string | null;
  offeredAt: string;
  expiresAt?: string | null;
  roundNo: number;
  photoUrls?: string[];
}
export interface Staff {
  userId: string;
  fullName: string | null;
  phone: string | null;
  verificationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  availability: 'ONLINE' | 'BUSY' | 'OFFLINE';
}
export interface QuoteLineInput {
  itemType: 'LABOR' | 'PART' | 'SURCHARGE' | 'DISCOUNT' | 'SUPPORT' | 'TRAVEL';
  description: string;
  quantity: number;
  unitPrice: number;
  serviceId?: string;
}

export const registerPartner = (input: RegisterPartnerInput) =>
  api<PartnerProfile>('/partner-registration', { method: 'POST', body: input });
export const getPartnerMe = () => api<PartnerProfile>('/partner/me');
export interface PartnerStats {
  completedToday: number;
  earnedToday: number;
  completedTotal: number;
  averageRating: number | null;
  reviewCount: number;
  activeJobs: number;
}
export const getPartnerStats = () => api<PartnerStats>('/partner/stats');
/** Khoản phí thợ còn phải xác nhận đã thu (đơn đã hủy do khách từ chối báo giá, payment PENDING). */
export interface PendingCollection {
  orderId: string;
  orderCode: string;
  amount: number;
  cancellationReason?: string | null;
}
export interface PartnerDashboard {
  profile: PartnerProfile;
  offers: Offer[];
  jobs: Offer[];
  stats: PartnerStats;
  pendingCollections?: PendingCollection[];
}
/** Một request cho cả màn dashboard (hồ sơ + lời mời + đơn đang làm + thống kê). */
export const getPartnerDashboard = () => api<PartnerDashboard>('/partner/dashboard');
export const updatePresence = (availability: PartnerProfile['availability'], lat?: number, lng?: number) =>
  api<PartnerProfile>('/partner/me/presence', { method: 'PATCH', body: { availability, lat, lng } });

export const listOffers = () => api<Offer[]>('/partner/offers');
export const listJobs = () => api<Offer[]>('/partner/jobs');
/** Nhận đơn; kèm toạ độ GPS hiện tại của thợ (nếu có) để backend tính phí di chuyển từ đó. */
export const acceptOffer = (assignmentId: string, coords?: { lat: number; lng: number }) =>
  api<Offer>(`/partner/offers/${assignmentId}/accept`, {
    method: 'POST',
    body: coords ? { lat: coords.lat, lng: coords.lng } : undefined,
  });
export const declineOffer = (assignmentId: string, reason?: string) =>
  api<void>(`/partner/offers/${assignmentId}/decline`, { method: 'POST', body: { reason } });

export const arriveAtOrder = (orderId: string) => api<Order>(`/orders/${orderId}/arrive`, { method: 'POST' });
export const startChecking = (orderId: string) => api<Order>(`/orders/${orderId}/check`, { method: 'POST' });
export const sendQuote = (orderId: string, items: QuoteLineInput[]) =>
  api<Quote>(`/orders/${orderId}/quotes`, { method: 'POST', body: { items } });
export const completeOrder = (orderId: string) => api<Order>(`/orders/${orderId}/complete`, { method: 'POST' });

export const listStaff = () => api<Staff[]>('/partner/shop/staff');
export const inviteStaff = (phone: string, fullName: string) =>
  api<Staff[]>('/partner/shop/staff', { method: 'POST', body: { phone, fullName } });

/** Nop / nop lai bo giay to KYC cho ho so doi tac da co (tho vao tiem qua loi moi, hoac tho bi tu choi) -> ho so ve PENDING. */
export const submitPartnerDocuments = (documents: RegisterPartnerInput['documents']) =>
  api<PartnerProfile>('/partner/me/documents', { method: 'PUT', body: { documents } });

/** Tho rut khoi don da nhan truoc khi toi noi: don duoc phat lai cho tho khac, khach khong bi huy. */
export const withdrawOrder = (orderId: string, reason?: string) =>
  api<void>(`/orders/${orderId}/withdraw`, { method: 'POST', body: reason ? { reason } : undefined });

/** Gui vi tri dinh ky khi dang truc. Chi doi vi tri, khong doi ONLINE/BUSY (khac updatePresence). */
export const updateLocation = (lat: number, lng: number) =>
  api<void>('/partner/me/location', { method: 'PUT', body: { lat, lng } });

export interface AdminPartnerItem {
  userId: string;
  fullName: string | null;
  phone: string | null;
  partnerType: 'INDIVIDUAL' | 'SHOP' | 'SHOP_STAFF';
  shopName?: string | null;
  verificationStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  availability: 'ONLINE' | 'BUSY' | 'OFFLINE';
  serviceCodes?: string[];
  documents?: { documentType: string; reviewStatus: string }[];
}

export interface AdminPartnerPage {
  items: AdminPartnerItem[];
  content?: AdminPartnerItem[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AdminKycDocumentItem {
  id: string;
  documentType: 'ID_FRONT' | 'ID_BACK' | 'SELFIE' | 'LICENSE' | 'OTHER';
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedByUserId?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  fileAvailable?: boolean;
  contentPath?: string;
}

/** Lay danh sach ho so doi tac theo trang thai KYC (danh cho ADMIN). */
export const listAdminPartners = (status?: 'PENDING' | 'APPROVED' | 'REJECTED', page = 0, size = 50) =>
  api<AdminPartnerPage>(`/admin/partners?${status ? `status=${status}&` : ''}page=${page}&size=${size}`);

/** Duyet (APPROVED) hoac Tu choi (REJECTED) ho so KYC cua doi tac (danh cho ADMIN). */
export const verifyAdminPartner = (partnerId: string, status: 'APPROVED' | 'REJECTED') =>
  api<AdminPartnerItem>(`/admin/partners/${partnerId}/verify`, { method: 'POST', body: { status } });

/** Lay danh sach giay to KYC da nop cua mot doi tac (danh cho ADMIN). */
export const listAdminPartnerDocuments = (partnerId: string) =>
  api<AdminKycDocumentItem[]>(`/admin/partners/${partnerId}/documents`);

