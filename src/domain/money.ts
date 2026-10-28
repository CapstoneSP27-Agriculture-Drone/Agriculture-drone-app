// Dinh dang tien VND — HAM DUY NHAT, cam dinh dang tay o man hinh (FRONTEND spec §8).
// formatVND(220000) => "220.000 d"
export function formatVND(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value)) + ' \u20ab';
}

// Ty le chiet khau he thong giu lai tren moi cuoc (tam tinh o FE vi BE chua tra commissionFee).
export const PLATFORM_COMMISSION_RATE = 0.1;
export function calcCommissionFee(total: number, rate: number = PLATFORM_COMMISSION_RATE): number {
  return Math.round(total * rate);
}
