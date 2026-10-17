import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';

import { ImageAsset } from '../api/uploads';
import { AuthPalettes } from '../constants/theme';

const palette = AuthPalettes.partner;

interface Props {
  label: string;
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
  value: ImageAsset | null;
  error?: string | null;
  /** Ảnh chân dung mở camera trước. */
  selfie?: boolean;
  onPick: (asset: ImageAsset) => void;
}

/** Ô chọn ảnh giấy tờ KYC: chụp mới hoặc lấy từ thư viện, xem trước, đánh dấu đã chọn. */
export function KycDocPicker({ label, hint, icon, value, error, selfie = false, onPick }: Props) {
  const [busy, setBusy] = useState(false);

  const take = async (source: 'camera' | 'library') => {
    setBusy(true);
    try {
      const perm = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Cần cấp quyền', source === 'camera' ? 'Hãy cho phép Fix&Go dùng camera để chụp giấy tờ.' : 'Hãy cho phép Fix&Go truy cập ảnh để chọn giấy tờ.');
        return;
      }
      // quality 0.5 + base64: true: expo-image-picker đọc & nén ảnh ngay ở tầng Native, tránh lỗi FormData trên Expo Go.
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            quality: 0.5,
            base64: true,
            cameraType: selfie ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
          })
        : await ImagePicker.launchImageLibraryAsync({
            quality: 0.5,
            base64: true,
            mediaTypes: ['images'],
          });
      if (result.canceled || !result.assets[0]) return;
      const a = result.assets[0];
      const ext = (a.mimeType?.split('/')[1] ?? a.uri.split('.').pop() ?? 'jpg').toLowerCase().replace('jpeg', 'jpg');
      const safeExt = ['jpg', 'png', 'webp', 'heic'].includes(ext) ? ext : 'jpg';
      onPick({
        uri: a.uri,
        name: a.fileName ?? `kyc_${Date.now()}.${safeExt}`,
        type: a.mimeType ?? (safeExt === 'jpg' ? 'image/jpeg' : `image/${safeExt}`),
        base64: a.base64 ?? null,
      });
    } finally {
      setBusy(false);
    }
  };

  const open = () =>
    Alert.alert(label, undefined, [
      { text: 'Chụp ảnh', onPress: () => void take('camera') },
      { text: 'Chọn từ thư viện', onPress: () => void take('library') },
      { text: 'Hủy', style: 'cancel' },
    ]);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={open}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}: đã chọn ảnh, chạm để đổi` : `${label}: chụp hoặc chọn ảnh`}
        style={({ pressed }) => [styles.tile, value && styles.tileDone, !!error && styles.tileError, pressed && styles.pressed]}
      >
        {value ? (
          <>
            <Image source={{ uri: value.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            <View style={styles.check}><Ionicons name="checkmark" size={16} color="#FFFFFF" /></View>
          </>
        ) : busy ? (
          <ActivityIndicator color={palette.accent} />
        ) : (
          <>
            <Ionicons name={icon} size={28} color={palette.accent} />
            <Text style={styles.tileText}>Chụp / chọn ảnh</Text>
          </>
        )}
      </Pressable>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.hint}>{hint}</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 4 },
  tile: { minHeight: 112, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: '#CBD5E1', backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden' },
  tileDone: { borderStyle: 'solid', borderColor: '#12B76A' },
  tileError: { borderColor: '#D92D20' },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.9 },
  tileText: { color: palette.accent, fontSize: 12, fontWeight: '800' },
  check: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: '#12B76A', alignItems: 'center', justifyContent: 'center' },
  label: { color: '#172033', fontSize: 13, fontWeight: '800' },
  hint: { color: '#667085', fontSize: 12, lineHeight: 15 },
  error: { color: '#B42318', fontSize: 12, fontWeight: '700' },
});
