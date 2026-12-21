/** Format integer VND amount, e.g. formatVND(220000) => "220.000 ₫". */
export function formatVND(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value)) + ' \u20ab';
}
