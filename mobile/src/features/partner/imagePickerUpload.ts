import * as ImagePicker from 'expo-image-picker';

import { uploadPrivateKycBase64, uploadPublicPhotoBase64 } from '../../api/partner';

export type PickSource = 'camera' | 'library';

export interface PickedUploadResult {
  localUri: string;
  remoteValue: string;
}

export async function pickBase64Image(
  source: PickSource,
  options?: { frontCamera?: boolean },
): Promise<{ uri: string; base64: string } | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Vui lòng cấp quyền Camera để chụp ảnh giấy tờ / thiết bị.');
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.72,
      base64: true,
      cameraType: options?.frontCamera
        ? ImagePicker.CameraType.front
        : ImagePicker.CameraType.back,
    });
    if (result.canceled || !result.assets?.[0]?.base64) {
      return null;
    }
    return { uri: result.assets[0].uri, base64: result.assets[0].base64 };
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Vui lòng cấp quyền Thư viện ảnh để chọn tệp.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.75,
    base64: true,
  });
  if (result.canceled || !result.assets?.[0]?.base64) {
    return null;
  }
  return { uri: result.assets[0].uri, base64: result.assets[0].base64 };
}

export async function pickAndUploadKycDocument(
  source: PickSource,
  options?: { frontCamera?: boolean },
): Promise<PickedUploadResult | null> {
  const picked = await pickBase64Image(source, options);
  if (!picked) {
    return null;
  }
  const storageKey = await uploadPrivateKycBase64(picked.base64);
  return { localUri: picked.uri, remoteValue: storageKey };
}

export async function pickAndUploadPublicPhoto(source: PickSource): Promise<PickedUploadResult | null> {
  const picked = await pickBase64Image(source);
  if (!picked) {
    return null;
  }
  const publicUrl = await uploadPublicPhotoBase64(picked.base64);
  return { localUri: picked.uri, remoteValue: publicUrl };
}
