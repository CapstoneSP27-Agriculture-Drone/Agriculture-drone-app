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
