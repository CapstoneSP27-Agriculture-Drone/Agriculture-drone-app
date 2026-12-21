import { Ionicons } from '@expo/vector-icons';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { UI } from '../../ui/tokens';

export interface DroneImageContainerProps {
  /** Optional product image source; renders a clean placeholder frame when omitted. */
  imageSource?: ImageSourcePropType;
  /** Accessible description for the drone visual. */
  accessibilityLabel?: string;
  /** Fixed responsive width/height aspect ratio (defaults to 16 / 10). */
  aspectRatio?: number;
  placeholderLabel?: string;
}

export function DroneImageContainer({
  imageSource,
  accessibilityLabel = 'Drone product image',
  aspectRatio = 16 / 10,
  placeholderLabel = 'Drone Image Placeholder',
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
            <Ionicons name="image-outline" size={32} color="#6B7280" />
          </View>
          <Text style={styles.placeholderTitle} numberOfLines={1}>
            {placeholderLabel}
          </Text>
          <Text style={styles.placeholderHint} numberOfLines={1}>
            Product visual container (contain)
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
    borderColor: '#E5E7EB',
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
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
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
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    textAlign: 'center',
  },
  placeholderHint: {
    fontSize: 12,
    color: UI.color.textSubtle,
    textAlign: 'center',
  },
});
