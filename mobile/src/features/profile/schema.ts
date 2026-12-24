import { z } from 'zod';

const VN_PHONE_REGEX = /^(0|\+84|84)[0-9]{8,10}$/;

export function formatPhoneForDisplay(phone?: string | null): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  if (trimmed.startsWith('+84') && trimmed.length >= 11) {
    return `0${trimmed.slice(3)}`;
  }
  return trimmed;
}

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Vui lòng nhập họ và tên (tối thiểu 2 ký tự).')
      .max(100, 'Họ và tên tối đa 100 ký tự.'),
    phone: z
      .string()
      .trim()
      .max(20, 'Số điện thoại tối đa 20 ký tự.')
      .refine(
        (val) => {
          if (!val) return true;
          const cleaned = val.replace(/[\s.()-]/g, '');
          return VN_PHONE_REGEX.test(cleaned);
        },
        'Số điện thoại không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).',
      ),
    email: z
      .string()
      .trim()
      .max(254, 'Email tối đa 254 ký tự.')
      .refine(
        (val) => !val || z.string().email().safeParse(val).success,
        'Địa chỉ email không đúng định dạng.',
      ),
    avatarUrl: z.string().trim().max(2000, 'Đường dẫn ảnh tối đa 2000 ký tự.'),
    province: z.string().trim().max(100, 'Tỉnh/Thành phố tối đa 100 ký tự.'),
    addressText: z.string().trim().max(500, 'Địa chỉ liên hệ tối đa 500 ký tự.'),
  })
  .superRefine((values, ctx) => {
    if (!values.phone.trim() && !values.email.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'Vui lòng nhập ít nhất Số điện thoại hoặc Email liên hệ.',
      });
    }
  });

export type UpdateProfileFormValues = z.infer<typeof updateProfileSchema>;
