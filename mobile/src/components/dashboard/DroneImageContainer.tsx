import { Ionicons } from '@expo/vector-icons';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { UI } from '../../ui/tokens';

export interface DroneImageContainerProps {
  /** Nguồn ảnh thực tế của máy bay; hiển thị khung chờ khi chưa có ảnh. */
  imageSource?: ImageSourcePropType;
  /** Mô tả trợ năng cho hình ảnh máy bay. */
  accessibilityLabel?: string;
  /** Tỉ lệ khung hình cố định đáp ứng (mặc định 16 / 10). */
  aspectRatio?: number;
  placeholderLabel?: string;
}

export function DroneImageContainer({
  imageSource,
  accessibilityLabel = 'Hình ảnh máy bay nông nghiệp',
  aspectRatio = 16 / 10,
  placeholderLabel = 'Chưa có hình ảnh máy bay',
}: DroneImageContainerProps) {
  return (
    <View style={[styles.card, { aspectRatio }]}>
      {imageSource ? (
        <Image
          source={imageSource}
          accessibilityLabel={accessibilityLabel}
          resizeMode="contain"
          style={styles.image}
        />
      ) : (
        <View style={styles.placeholderFrame} accessible accessibilityLabel={placeholderLabel}>
          <View style={styles.placeholderIconWrap}>
            <Ionicons name="image-outline" size={32} color={UI.color.primary} />
          </View>
          <Text style={styles.placeholderTitle} numberOfLines={1}>
            {placeholderLabel}
          </Text>
          <Text style={styles.placeholderHint} numberOfLines={1}>
            Thêm hoặc chọn máy bay để hiển thị hình ảnh
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    backgroundColor: UI.color.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholderFrame: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: UI.color.accent,
    backgroundColor: UI.color.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  placeholderIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: UI.color.primary,
    textAlign: 'center',
  },
  placeholderHint: {
    fontSize: 12,
    color: UI.color.textSubtle,
    textAlign: 'center',
  },
});
