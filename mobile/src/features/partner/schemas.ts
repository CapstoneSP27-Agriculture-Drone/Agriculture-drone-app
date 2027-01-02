import { z } from 'zod';

import type { LicenseClass } from '../../api/partner';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VN_PHONE_REGEX = /^(0|\+84)[0-9]{8,11}$/;

function parseIsoDate(raw: string): Date | null {
  if (!ISO_DATE_REGEX.test(raw)) {
    return null;
  }
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function isAtLeast18YearsOld(dobStr: string): boolean {
  const dob = parseIsoDate(dobStr);
  if (!dob) return false;
  const today = todayUtc();
  const cutoff = new Date(
    Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()),
  );
  return dob.getTime() <= cutoff.getTime();
}

function isFutureDate(dateStr: string): boolean {
  const dt = parseIsoDate(dateStr);
  if (!dt) return false;
  return dt.getTime() > todayUtc().getTime();
}

export const flightProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập tên đối tác / đội bay (tối thiểu 2 ký tự).')
    .max(150, 'Tên tối đa 150 ký tự.'),
  contactPhone: z
    .string()
    .trim()
    .regex(VN_PHONE_REGEX, 'Số điện thoại không hợp lệ (ví dụ 0901234567).'),
  dateOfBirth: z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, 'Nhập ngày sinh theo định dạng NĂM-THÁNG-NGÀY (ví dụ 1998-05-20).')
    .refine(isAtLeast18YearsOld, 'Đối tác phải đủ 18 tuổi trở lên.'),
  licenseNo: z
    .string()
    .trim()
    .min(3, 'Vui lòng nhập số giấy phép điều khiển.')
    .max(60, 'Số giấy phép tối đa 60 ký tự.'),
  licenseClass: z.enum(['EQUIPMENT_CONTROL', 'BASIC_UNDER_2KG']),
  licenseIssuedDate: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || (parseIsoDate(val) !== null && parseIsoDate(val)!.getTime() <= todayUtc().getTime()),
      'Ngày cấp phải đúng định dạng NĂM-THÁNG-NGÀY và không lớn hơn hôm nay.',
    ),
  licenseExpiryDate: z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, 'Nhập ngày hết hạn theo định dạng NĂM-THÁNG-NGÀY.')
    .refine(isFutureDate, 'Giấy phép điều khiển đã hết hạn hoặc không hợp lệ.'),
  licenseStorageKey: z
    .string()
    .trim()
    .min(1, 'Vui lòng tải lên ảnh giấy phép điều khiển.'),
  issuingAuthority: z.string().trim().max(150).optional(),
  baseLat: z
    .string()
    .trim()
    .min(1, 'Vui lòng chọn vị trí tâm trên bản đồ hoặc bấm Lấy vị trí hiện tại.')
    .refine(
      (v) => v.length > 0 && Number.isFinite(Number(v)) && Number(v) >= -90 && Number(v) <= 90,
      'Vĩ độ phải từ -90 đến 90.',
    ),
  baseLng: z
    .string()
    .trim()
    .min(1, 'Vui lòng chọn vị trí tâm trên bản đồ hoặc bấm Lấy vị trí hiện tại.')
    .refine(
      (v) => v.length > 0 && Number.isFinite(Number(v)) && Number(v) >= -180 && Number(v) <= 180,
      'Kinh độ phải từ -180 đến 180.',
    ),
  serviceRadiusKm: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập bán kính phục vụ (km).')
    .refine(
      (v) => v.length > 0 && Number.isFinite(Number(v)) && Number(v) >= 0.1 && Number(v) <= 300,
      'Bán kính phục vụ phải từ 0.1 đến 300 km.',
    ),
  serviceAreaGeojson: z.string().trim().max(20000).optional(),
  province: z.string().trim().max(100).optional(),
  addressText: z.string().trim().max(1000).optional(),
  flightPermitNo: z.string().trim().max(60, 'Số giấy phép bay tối đa 60 ký tự.').optional(),
  flightPermitExpiryDate: z.string().trim().optional(),
  flightPermitStorageKey: z.string().trim().max(500).optional(),
}).superRefine((vals, ctx) => {
  const no = (vals.flightPermitNo ?? '').trim();
  const exp = (vals.flightPermitExpiryDate ?? '').trim();
  const key = (vals.flightPermitStorageKey ?? '').trim();
  const hasAny = Boolean(no || exp || key);
  if (!hasAny) {
    return;
  }
  if (!no) {
    ctx.addIssue({
      code: 'custom',
      path: ['flightPermitNo'],
      message: 'Vui lòng nhập số giấy phép bay.',
    });
  }
  if (!exp || !ISO_DATE_REGEX.test(exp)) {
    ctx.addIssue({
      code: 'custom',
      path: ['flightPermitExpiryDate'],
      message: 'Nhập ngày hết hạn giấy phép bay theo định dạng NĂM-THÁNG-NGÀY.',
    });
  } else if (!isFutureDate(exp)) {
    ctx.addIssue({
      code: 'custom',
      path: ['flightPermitExpiryDate'],
      message: 'Giấy phép bay phải còn thời hạn hiệu lực.',
    });
  }
  if (!key) {
    ctx.addIssue({
      code: 'custom',
      path: ['flightPermitStorageKey'],
      message: 'Vui lòng tải lên ảnh giấy phép bay.',
    });
  }
});

export type FlightProfileFormValues = z.infer<typeof flightProfileSchema>;

function parseLocaleDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

export function createDroneFormSchema(partnerLicenseClass?: LicenseClass | null) {
  return z
    .object({
      brand: z.string().trim().min(1, 'Vui lòng nhập hãng sản xuất (ví dụ DJI, XAG).').max(60),
      modelName: z.string().trim().min(1, 'Vui lòng nhập dòng máy bay (ví dụ Agras T50).').max(100),
      serialNumber: z.string().trim().min(2, 'Vui lòng nhập số sê-ri máy.').max(80),
      registrationNo: z
        .string()
        .trim()
        .min(2, 'Vui lòng nhập số giấy chứng nhận đăng ký.')
        .max(60),
      registrationExpiryDate: z
        .string()
        .trim()
        .regex(ISO_DATE_REGEX, 'Nhập ngày hết hạn theo định dạng NĂM-THÁNG-NGÀY.')
        .refine(isFutureDate, 'Giấy chứng nhận đăng ký phải còn thời hạn hiệu lực.'),
      registrationDocKey: z
        .string()
        .trim()
        .min(1, 'Vui lòng tải lên ảnh giấy chứng nhận đăng ký máy bay.'),
      nickname: z.string().trim().max(60).optional(),
      maxTakeoffWeightKg: z
        .string()
        .trim()
        .refine((v) => !Number.isNaN(parseLocaleDecimal(v)) && parseLocaleDecimal(v) > 0, 'Khối lượng cất cánh phải > 0 kg.'),
      tankCapacityL: z
        .string()
        .trim()
        .refine((v) => !Number.isNaN(parseLocaleDecimal(v)) && parseLocaleDecimal(v) > 0, 'Dung tích bình phải > 0 lít.'),
      swathWidthM: z
        .string()
        .trim()
        .refine((v) => !Number.isNaN(parseLocaleDecimal(v)) && parseLocaleDecimal(v) > 0, 'Bề rộng phun phải > 0 mét.'),
      productivityHaPerHour: z
        .string()
        .trim()
        .refine((v) => !Number.isNaN(parseLocaleDecimal(v)) && parseLocaleDecimal(v) > 0, 'Năng suất phải > 0 ha/giờ.'),
      imageUrl: z.string().trim().min(1, 'Vui lòng tải lên ảnh thực tế của máy bay.'),
    })
    .superRefine((values, ctx) => {
      const weight = parseLocaleDecimal(values.maxTakeoffWeightKg);
      if (!Number.isNaN(weight) && weight >= 2 && partnerLicenseClass === 'BASIC_UNDER_2KG') {
        ctx.addIssue({
          code: 'custom',
          path: ['maxTakeoffWeightKg'],
          message:
            'Máy bay từ 2 kg trở lên yêu cầu giấy phép hạng điều khiển bằng thiết bị.',
        });
      }
    });
}

export type DroneFormValues = z.infer<ReturnType<typeof createDroneFormSchema>>;
