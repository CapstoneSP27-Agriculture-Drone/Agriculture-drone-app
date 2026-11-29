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
  description?: string | null;
  basePrice?: number;
  price?: number;
  /** Badge text tuỳ chọn, ví dụ "10 phút", "Phổ biến" */
  badge?: string | null;
  badgeColor?: 'primary' | 'secondary' | 'tertiary' | null;
  /** Icon key để map sang Ionicons hoặc icon lib khác */
  iconKey?: string | null;
}

/** Chuyển DTO từ BE → ServiceItem dùng trong UI. */
export function toServiceItem(dto: ServiceDto): ServiceItem {
  const priceVal = Number(dto.basePrice ?? dto.price ?? 0);
  return {
    id: dto.id,
    name: dto.name,
    desc: dto.description ?? '',
    price: priceVal,
    priceDisplay: new Intl.NumberFormat('vi-VN').format(Math.round(priceVal)),
    badge: dto.badge ?? undefined,
    badgeColor: dto.badgeColor ?? undefined,
    icon: dto.iconKey ?? 'construct-outline',
  };
}

/** Lấy toàn bộ danh sách dịch vụ từ backend (có timeout phòng hờ BE treo). */
export async function fetchServices(timeoutMs = 4000): Promise<ServiceItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const dtos = await api<ServiceDto[]>('/services', {
      auth: false,
      signal: controller.signal,
    });
    return dtos.map(toServiceItem);
  } finally {
    clearTimeout(timer);
  }
}

