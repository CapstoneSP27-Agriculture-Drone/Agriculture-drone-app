import type { User } from '@supabase/supabase-js';

import type { PartnerStateLabel } from '../../api/partner';
import type { KycStatus, UserResponse, UserRole } from '../../api/user';

export interface StatusBadgeStyle {
  label: string;
  bg: string;
  text: string;
  dotColor: string;
}

/**
 * Resolve display name with 3-tier fallback:
 * 1. Backend `fullName` from GET /api/v1/users/me
 * 2. Supabase `user_metadata.full_name` or `user_metadata.name`
 * 3. Prefix before `@` of email (e.g. nguyenvana@gmail.com -> nguyenvana)
 * 4. Default "Người dùng AgriDrone"
 */
export function resolveDisplayName(
  me?: UserResponse | null,
  user?: User | null,
): string {
  const backendName = me?.fullName?.trim();
  if (backendName) {
    return backendName;
  }

  const metadata = user?.user_metadata as
    | { full_name?: unknown; name?: unknown }
    | undefined;
  const metaFullName =
    typeof metadata?.full_name === 'string' ? metadata.full_name.trim() : '';
  if (metaFullName) {
    return metaFullName;
  }

  const metaName =
    typeof metadata?.name === 'string' ? metadata.name.trim() : '';
  if (metaName) {
    return metaName;
  }

  const email = (me?.email ?? user?.email ?? '').trim();
  if (email) {
    const atIndex = email.indexOf('@');
    const prefix = atIndex > 0 ? email.slice(0, atIndex).trim() : email;
    if (prefix) {
      return prefix;
    }
  }

  return 'Người dùng AgriDrone';
}

export function resolveRoleLabel(role?: UserRole): string {
  switch (role) {
    case 'PARTNER':
      return 'Đối tác bay';
    case 'PILOT':
      return 'Phi công';
    case 'ADMIN':
      return 'Quản trị viên';
    default:
      return 'Nông dân';
  }
}

export function resolveKycBadge(status?: KycStatus): StatusBadgeStyle {
  switch (status) {
    case 'APPROVED':
      return {
        label: 'Đã xác thực',
        bg: '#F0FDFA',
        text: '#0F766E',
        dotColor: '#2DD4BF',
      };
    case 'RETRY_REQUIRED':
      return {
        label: 'Cần chụp lại',
        bg: '#FEF3C7',
        text: '#B45309',
        dotColor: '#D97706',
      };
    case 'PENDING':
      return {
        label: 'Chờ duyệt',
        bg: '#FFFBEB',
        text: '#B45309',
        dotColor: '#F59E0B',
      };
    case 'REJECTED':
      return {
        label: 'Bị từ chối',
        bg: '#FEF2F2',
        text: '#B91C1C',
        dotColor: '#EF4444',
      };
    default:
      return {
        label: 'Chưa xác thực',
        bg: '#F3F4F6',
        text: '#4B5563',
        dotColor: '#9CA3AF',
      };
  }
}

export function resolvePartnerBadge(
  stateLabel?: PartnerStateLabel,
): StatusBadgeStyle {
  switch (stateLabel) {
    case 'ACTIVE':
      return {
        label: 'Đang hoạt động',
        bg: '#F0FDFA',
        text: '#0F766E',
        dotColor: '#2DD4BF',
      };
    case 'SUBMITTED':
      return {
        label: 'Chờ duyệt',
        bg: '#FFFBEB',
        text: '#B45309',
        dotColor: '#F59E0B',
      };
    case 'DOC_REJECTED':
      return {
        label: 'Cần bổ sung',
        bg: '#FEF2F2',
        text: '#B91C1C',
        dotColor: '#EF4444',
      };
    case 'SUSPENDED':
      return {
        label: 'Tạm ngưng',
        bg: '#FEF2F2',
        text: '#B91C1C',
        dotColor: '#EF4444',
      };
    default:
      return {
        label: 'Đăng ký ngay',
        bg: '#F0FDFA',
        text: '#0F766E',
        dotColor: '#14B8A6',
      };
  }
}
