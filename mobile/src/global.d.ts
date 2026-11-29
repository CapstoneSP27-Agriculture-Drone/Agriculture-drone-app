/**
 * global.d.ts — Khai báo module cho các file CSS.
 *
 * Tại sao cần file này?
 * TypeScript không hiểu file .css hoặc .module.css theo mặc định.
 * Trong dự án này có 2 loại import CSS:
 *
 *   1. import '@/global.css'          → side-effect import (không dùng giá trị trả về)
 *      → khai báo dưới dạng module rỗng: TypeScript cho phép nhưng không cấp type.
 *
 *   2. import classes from './animated-icon.module.css'  → CSS Modules
 *      → cần trả về { [className: string]: string } để TypeScript hiểu
 *        classes.expoLogoBackground là string hợp lệ.
 *
 * File này được đặt trong src/ và được trỏ đến bởi tsconfig.json ("include": ["src/global.d.ts"]).
 * CI runner không cần chạy `expo start` để sinh file này — nó luôn có sẵn trong repo.
 */

// ── CSS Modules: import classes from '*.module.css' ────────────────────────
// Trả về Record<string, string> để classes.anyClassName được TypeScript chấp nhận.
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}

// ── CSS toàn cục: import '@/global.css' hoặc import './styles.css' ──────────
// Side-effect import — không có giá trị export, TypeScript chỉ cần biết module tồn tại.
declare module '*.css' {
  const content: undefined;
  export default content;
}
