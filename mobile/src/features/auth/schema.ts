import { z } from 'zod';

export const loginEmailSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập địa chỉ email')
    .email('Địa chỉ email không hợp lệ'),
  acceptedTerms: z.boolean().refine((val) => val === true, {
    message: 'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách quyền riêng tư',
  }),
});

export type LoginEmailFormValues = z.infer<typeof loginEmailSchema>;

export const OTP_LENGTH = 6;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

/**
 * Translates common Supabase Auth OTP / network errors into friendly Vietnamese messages.
 */
export function mapSupabaseAuthError(error: { message?: string; status?: number } | null): string {
  if (!error) return 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.';

  const msg = (error.message ?? '').toLowerCase();
  const status = error.status;

  if (status === 429 || msg.includes('rate limit') || msg.includes('security purposes') || msg.includes('too many')) {
    return 'Bạn gửi yêu cầu quá nhanh. Vui lòng đợi 60 giây rồi thử lại.';
  }
  if (msg.includes('expired') || msg.includes('otp_expired')) {
    return 'Mã xác nhận đã hết hạn. Vui lòng bấm "Gửi lại mã".';
  }
  if (msg.includes('invalid') && (msg.includes('otp') || msg.includes('token') || msg.includes('code'))) {
    return 'Mã xác nhận không đúng. Vui lòng kiểm tra lại 6 chữ số trong email.';
  }
  if (msg.includes('invalid') && msg.includes('email')) {
    return 'Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại.';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('timeout')) {
    return 'Không thể kết nối tới máy chủ xác thực. Vui lòng kiểm tra kết nối mạng.';
  }

  return error.message || 'Xác thực thất bại. Vui lòng thử lại.';
}
