import { z } from 'zod';

const VN_PHONE_INPUT_REGEX = /^(0|\+84|84)[0-9]{8,10}$/;

export function normalizeVnPhoneE164(raw: string): string {
  const digits = raw.trim().replace(/[\s.-]/g, '');
  if (digits.startsWith('+84')) {
    return digits;
  }
  if (digits.startsWith('84')) {
    return `+${digits}`;
  }
  if (digits.startsWith('0')) {
    return `+84${digits.slice(1)}`;
  }
  return digits;
}

/** Same rule as the backend: 0, 84 or +84 followed by 9 digits. */
export function isVnPhone(raw: string): boolean {
  return /^(0|84|\+84)[0-9]{9}$/.test(raw.replace(/[\s.-]/g, ''));
}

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

export const loginOtpTargetSchema = z
  .object({
    mode: z.enum(['phone', 'email']),
    target: z.string().trim().min(1, 'Vui lòng nhập thông tin đăng nhập'),
    acceptedTerms: z.boolean().refine((val) => val === true, {
      message: 'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách quyền riêng tư',
    }),
  })
  .superRefine((vals, ctx) => {
    const cleaned = vals.target.replace(/[\s.-]/g, '');
    if (vals.mode === 'phone') {
      if (!VN_PHONE_INPUT_REGEX.test(cleaned)) {
        ctx.addIssue({
          code: 'custom',
          path: ['target'],
          message: 'Số điện thoại không hợp lệ (ví dụ 0901234567 hoặc +84901234567)',
        });
      }
    } else {
      const emailCheck = z.string().email().safeParse(vals.target.trim());
      if (!emailCheck.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['target'],
          message: 'Địa chỉ email không hợp lệ',
        });
      }
    }
  });

export type LoginOtpTargetFormValues = z.infer<typeof loginOtpTargetSchema>;

export const verifyOtpSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/, 'Mã OTP phải gồm 6–8 chữ số'),
});

export type VerifyOtpFormValues = z.infer<typeof verifyOtpSchema>;

export const kycFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập họ và tên theo CCCD.')
    .max(100, 'Họ và tên tối đa 100 ký tự.'),
  idNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{9,12}$/, 'Số CCCD/CMND phải gồm 9 đến 12 chữ số.'),
  phone: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập số điện thoại.')
    .refine(isVnPhone, 'Số điện thoại không hợp lệ (ví dụ 0901234567).'),
  idFrontKey: z.string().trim().min(1, 'Vui lòng tải ảnh mặt trước CCCD.'),
  idBackKey: z.string().trim().min(1, 'Vui lòng tải ảnh mặt sau CCCD.'),
  selfieKey: z.string().trim().min(1, 'Vui lòng chụp ảnh chân dung xác thực.'),
});

export type KycFormValues = z.infer<typeof kycFormSchema>;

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
