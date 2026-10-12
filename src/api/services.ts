// src/api/services.ts
// Lấy danh sách dịch vụ từ backend — GET /services
// Trả về ServiceItem[] (khớp với type frontend).
import { api } from './client';
import { ServiceItem } from '../types';

/**
 * DTO từ backend — có thể lệch tên field với ServiceItem frontend.
 * Map lại ở `toServiceItem()` bên dưới.
 */
export interface ServiceDto {
  id: string;
  name: string;
  description: string;
  basePrice: number;
  /** Badge text tuỳ chọn, ví dụ "10 phút", "Phổ biến" */
  badge?: string | null;
  badgeColor?: 'primary' | 'secondary' | 'tertiary' | null;
  /** Icon key để map sang Ionicons hoặc icon lib khác */
  iconKey?: string | null;
}

/** Chuyển DTO từ BE → ServiceItem dùng trong UI. */
export function toServiceItem(dto: ServiceDto): ServiceItem {
  return {
    id: dto.id,
    name: dto.name,
    desc: dto.description,
    price: dto.basePrice,
    priceDisplay: dto.basePrice.toLocaleString('vi-VN').replace(/\./g, '.'),
    badge: dto.badge ?? undefined,
    badgeColor: dto.badgeColor ?? undefined,
    icon: dto.iconKey ?? 'construct-outline',
  };
}

/** Lấy toàn bộ danh sách dịch vụ từ backend. */
export async function fetchServices(): Promise<ServiceItem[]> {
  const dtos = await api<ServiceDto[]>('/services', { auth: false });
  return dtos.map(toServiceItem);
}
