import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { ApiService, Pricing, getPricing, listServices } from '../api/catalog';
import { ServiceItem } from '../types';
import { SERVICES as STATIC_SERVICES, DEFAULT_CALL_OUT_FEE } from '../constants/data';

const FALLBACK_PRICING: Pricing = {
  callOutFee: DEFAULT_CALL_OUT_FEE,
  travelPerKm: 12000,
  travelFreeKm: 3,
};

/** Biểu tượng chỉ là trang trí theo mã dịch vụ; tên, mô tả, giá luôn lấy từ BE. */
const SERVICE_ICONS: Record<string, string> = {
  'tire-patch': 'album',
  'tire-pump': 'air',
  'tube-replace': 'donut_large',
  'battery-jump': 'battery_charging_full',
  'chain-fix': 'settings',
  'chain-clean': 'cleaning_services',
  'oil-change': 'water_drop',
  towing: 'rv_hookup',
};

function toServiceItem(s: ApiService): ServiceItem {
  return {
    id: s.id,
    name: s.name,
    desc: s.description ?? '',
    price: s.price,
    priceDisplay: new Intl.NumberFormat('vi-VN').format(Math.round(s.price)),
    icon: SERVICE_ICONS[s.id] ?? 'build',
  };
}

interface CatalogState {
  services: ServiceItem[];
  pricing: Pricing | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  findService: (id: string) => ServiceItem | undefined;
}

const CatalogContext = createContext<CatalogState | null>(null);

export function CatalogProvider({ children }: { children: React.ReactNode }) {
  const [services, setServices] = useState<ServiceItem[]>(STATIC_SERVICES);
  const [pricing, setPricing] = useState<Pricing | null>(FALLBACK_PRICING);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    // Tách riêng 2 fetch: pricing failure không được kéo services xuống theo.
    // getPricing có thể 404 nếu backend chưa expose endpoint — fallback về FALLBACK_PRICING.
    getPricing()
      .then((price) => { if (!cancelled && price) setPricing(price); })
      .catch(() => {
        if (!cancelled) setPricing(FALLBACK_PRICING);
      });

    listServices()
      .then((list) => {
        if (cancelled) return;
        const mapped = list.map(toServiceItem);
        // Fallback: nếu BE trả về mảng rỗng hoặc lỗi → dùng SERVICES tĩnh có dấu
        setServices(mapped.length > 0 ? mapped : STATIC_SERVICES);
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // API lỗi mạng / BE chưa chạy → hiện SERVICES tĩnh thay vì màn trắng
        setServices(STATIC_SERVICES);
        setError(e instanceof Error ? e.message : 'Không tải được danh mục dịch vụ.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const value = useMemo<CatalogState>(
    () => ({ services, pricing, loading, error, reload, findService: (id) => services.find((s) => s.id === id) }),
    [services, pricing, loading, error, reload],
  );
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogState {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside CatalogProvider');
  return ctx;
}
