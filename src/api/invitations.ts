// Loi moi vao tiem (AUTHZ §6.3). Chu tiem chi MOI; tai khoan nguoi duoc moi chi doi khi chinh ho chap nhan.
import { api } from './client';
import type { PartnerProfile } from './partner';

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';

export interface Invitation {
  id: string;
  shopId: string;
  shopName: string | null;
  inviteePhone: string;
  inviteeName: string;
  status: InvitationStatus;
  createdAt: string;
  expiresAt: string;
}

// Nguoi duoc moi (khach hoac tho ca nhan)
export const listMyInvitations = () => api<Invitation[]>('/invitations');
export const acceptInvitation = (id: string) => api<PartnerProfile>(`/invitations/${id}/accept`, { method: 'POST' });
export const declineInvitation = (id: string) => api<void>(`/invitations/${id}/decline`, { method: 'POST' });

// Chu tiem
export const listShopInvitations = () => api<Invitation[]>('/partner/shop/invitations');
export const cancelShopInvitation = (id: string) => api<void>(`/partner/shop/invitations/${id}`, { method: 'DELETE' });
export const removeShopStaff = (userId: string) => api<void>(`/partner/shop/staff/${userId}`, { method: 'DELETE' });

// Nhan vien tu roi tiem
export const leaveShop = () => api<void>('/partner/shop/leave', { method: 'POST' });
