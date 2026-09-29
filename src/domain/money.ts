// Dinh dang tien VND — HAM DUY NHAT, cam dinh dang tay o man hinh (FRONTEND spec §8).
// formatVND(220000) => "220.000 d"
export function formatVND(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value)) + ' \u20ab';
}
