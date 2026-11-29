# src/ui — thành phần giao diện dùng chung

Mục đích: mọi màn hình có cùng một cảm giác khi bấm, khi xuất hiện và khi đang tải. Các file ở đây là **file mới**, màn hình cũ không bắt buộc phải đổi.

| File | Dùng khi |
|---|---|
| `Tap.tsx` | Thay `TouchableOpacity`: nhấn co nhẹ (0.97) trong 120 ms, tự nới vùng chạm lên 44 pt, có `accessibilityRole="button"`. Thêm `haptic` cho nút chốt việc (xác nhận, nhận đơn, thanh toán). |
| `FadeInView.tsx` | Khối xuất hiện một lần khi vào màn hình (thẻ, dòng danh sách). Truyền `index` để so le 40 ms. Không dùng cho thứ người dùng thấy hàng chục lần mỗi ngày. |
| `states.tsx` | `Skeleton` (đang tải), `EmptyState` (chưa có dữ liệu, kèm việc nên làm), `ErrorState` (lỗi, có nút Thử lại). |
| `motion.ts` | Đường cong và thời lượng chuyển động dùng chung. Luôn theo cài đặt "giảm chuyển động" của hệ thống. |
| `tokens.ts` | Màu chữ/trạng thái đã đạt tương phản 4.5:1, cỡ chữ tối thiểu 12, kích thước chạm tối thiểu 44. |

## Quy ước
- Chữ không nhỏ hơn 12. Chữ phụ dùng `UI.color.textSubtle` (4.8:1) hoặc đậm hơn, không dùng xám nhạt hơn.
- Nút chỉ có biểu tượng phải có `accessibilityLabel`.
- Biểu tượng lấy từ `@expo/vector-icons`, không dùng emoji làm biểu tượng.
- Chỉ animate `transform` và `opacity`.

Nhiều màn hình đang `import { Tap as TouchableOpacity }` để đổi hiệu ứng bấm mà không phải sửa từng thẻ JSX (tránh conflict khi nhiều người cùng sửa). Khi các nhánh đã merge hết, có thể đổi tên thẻ thành `<Tap>` trong một commit riêng.
