import * as Location from 'expo-location';

import { uploadPrivateKycBase64 } from '../../api/partner';
import { pickBase64Image } from '../partner/imagePickerUpload';
import { getBestCurrentLocation, type AccurateLocationFix } from './locationHelper';

/** Sai số lớn hơn mức này (thường do chỉ cấp vị trí gần đúng) thì không biết ảnh có ở vườn hay không */
const MAX_PHOTO_GPS_ERROR_M = 100;
const PHOTO_GPS_TIMEOUT_MS = 15_000;

export interface CapturedFieldPhoto {
  localUri: string;
  storageKey: string;
  lat: number;
  lng: number;
  takenAt: string;
}

async function ensureLocationReady(): Promise<void> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Hãy cho phép app dùng vị trí. Ảnh vườn cần GPS để chứng minh chụp tại ruộng.');
  }
  if (!(await Location.hasServicesEnabledAsync())) {
    throw new Error('Hãy bật GPS (Vị trí) trên điện thoại rồi chụp lại.');
  }
}

async function locatePhoto(): Promise<AccurateLocationFix> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PHOTO_GPS_TIMEOUT_MS);
  });
  const fix = await Promise.race([getBestCurrentLocation(6000).catch(() => null), timeout]);
  clearTimeout(timer);
  if (!fix) {
    throw new Error('Chưa lấy được GPS cho ảnh. Ra chỗ thoáng rồi chụp lại.');
  }
  if (fix.accuracyMeters !== null && fix.accuracyMeters > MAX_PHOTO_GPS_ERROR_M) {
    throw new Error(
      `GPS đang lệch tới ${fix.accuracyMeters} m. Bật "Vị trí chính xác" cho app, ra chỗ thoáng rồi chụp lại.`,
    );
  }
  return fix;
}

/** BPMN M_Thêm Vườn, bước 5: chụp bằng camera của app, kèm GPS lúc chụp. Trả null khi khách hủy chụp. */
export async function captureFieldPhoto(): Promise<CapturedFieldPhoto | null> {
  // Kiểm tra trước khi mở camera để khách không chụp xong mới biết thiếu GPS
  await ensureLocationReady();
  const picked = await pickBase64Image('camera');
  if (!picked) return null;
  const takenAt = new Date().toISOString();
  const fix = await locatePhoto();
  const storageKey = await uploadPrivateKycBase64(picked.base64);
  return { localUri: picked.uri, storageKey, lat: fix.lat, lng: fix.lng, takenAt };
}
