import React, { useEffect, useRef } from 'react';
import { Animated, ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Tap as TouchableOpacity } from '../ui/Tap';
import { OrderStatus } from '../domain/status';
import { customerBannerMeta, mechanicBannerMeta } from '../domain/order-route';
import { AuthPalettes } from '../constants/theme';
import { OrderPhotoGallery } from './OrderPhotoGallery';

export interface ActiveOrderBannerProps {
  variant: 'customer' | 'partner';
  orderCode: string;
  status: OrderStatus;
  serviceName: string;
  /** Tên thợ (nếu là màn Khách) hoặc tên khách hàng (nếu là màn Thợ). */
  counterpartName?: string | null;
  addressText?: string | null;
  photoUrls?: string[];
  loading?: boolean;
  onPress: () => void;
}

export function ActiveOrderBanner({
  variant,
  orderCode,
  status,
  serviceName,
  counterpartName,
  addressText,
  photoUrls,
  loading = false,
  onPress,
}: ActiveOrderBannerProps) {
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 950,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 950,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const isCustomer = variant === 'customer';
  const palette = isCustomer ? AuthPalettes.customer : AuthPalettes.partner;
  const meta = isCustomer ? customerBannerMeta(status) : mechanicBannerMeta(status);

  const ringScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.85],
  });
  const ringOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0],
  });

  const ctaLabel = isCustomer ? 'Tiếp tục theo dõi' : 'Vào xử lý cuốc';
  const counterpartPrefix = isCustomer ? 'Thợ phụ trách:' : 'Khách hàng:';

  return (
    <View
      style={[
        styles.card,
        isCustomer ? styles.cardCustomer : styles.cardPartner,
        meta.urgent && styles.cardUrgent,
      ]}
    >
      {/* Top Status Strip */}
      <TouchableOpacity
        style={styles.touchArea}
        onPress={onPress}
        disabled={loading}
        activeOpacity={0.88}
        accessibilityRole="button"
        accessibilityLabel={`${meta.headline} - ${serviceName} - ${ctaLabel}`}
      >
        <View style={styles.topRow}>
          <View style={[styles.livePill, isCustomer ? styles.livePillCustomer : styles.livePillPartner]}>
            <View style={styles.dotWrap}>
              <Animated.View
                style={[
                  styles.dotPulse,
                  {
                    backgroundColor: isCustomer ? '#EA580C' : '#10B981',
                    transform: [{ scale: ringScale }],
                    opacity: ringOpacity,
                  },
                ]}
              />
              <View
                style={[
                  styles.dotCore,
                  { backgroundColor: isCustomer ? '#EA580C' : '#10B981' },
                ]}
              />
            </View>
            <Text style={[styles.liveText, isCustomer ? styles.liveTextCustomer : styles.liveTextPartner]}>
              ĐANG DIỄN RA
            </Text>
          </View>

          <View style={styles.topRightRow}>
            <View
              style={[
                styles.stepBadge,
                meta.urgent
                  ? styles.stepBadgeUrgent
                  : isCustomer
                    ? styles.stepBadgeCustomer
                    : styles.stepBadgePartner,
              ]}
            >
              <Text
                style={[
                  styles.stepBadgeText,
                  meta.urgent
                    ? styles.stepBadgeTextUrgent
                    : isCustomer
                      ? styles.stepBadgeTextCustomer
                      : styles.stepBadgeTextPartner,
                ]}
              >
                {meta.stepBadge}
              </Text>
            </View>
            <Text style={styles.orderCode}>#{orderCode}</Text>
          </View>
        </View>

        {/* Main Progress Content */}
        <View style={styles.mainRow}>
          <View
            style={[
              styles.iconBox,
              { backgroundColor: meta.urgent ? '#DC2626' : palette.accent },
            ]}
          >
            <Ionicons name={meta.icon as any} size={22} color="#FFFFFF" />
          </View>

          <View style={styles.copyCol}>
            <Text style={styles.headline}>{meta.headline}</Text>
            <Text style={styles.serviceLine} numberOfLines={1}>
              Dịch vụ: <Text style={styles.serviceStrong}>{serviceName}</Text>
            </Text>
            {!!counterpartName && (
              <Text style={styles.metaLine} numberOfLines={1}>
                {counterpartPrefix} <Text style={styles.metaStrong}>{counterpartName}</Text>
              </Text>
            )}
            {!!addressText && (
              <View style={styles.addrRow}>
                <Ionicons name="location-outline" size={13} color="#64748B" />
                <Text style={styles.addrText} numberOfLines={1}>
                  {addressText}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Prominent Action Button */}
        <View
          style={[
            styles.ctaButton,
            { backgroundColor: meta.urgent ? '#DC2626' : palette.accent },
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Text style={styles.ctaText}>{ctaLabel}</Text>
              <Ionicons name="arrow-forward-circle" size={19} color="#FFFFFF" />
            </>
          )}
        </View>
      </TouchableOpacity>

      {/* Optional Scene Photos Preview for Partner */}
      {!isCustomer && (photoUrls?.length ?? 0) > 0 && (
        <View style={styles.galleryWrap}>
          <OrderPhotoGallery
            photoUrls={photoUrls}
            label="Ảnh hiện trường đính kèm"
            thumbSize={58}
            accentColor={palette.accent}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 14,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 5,
  },
  cardCustomer: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FB923C',
    shadowColor: '#EA580C',
  },
  cardPartner: {
    backgroundColor: '#EFF6FF',
    borderColor: '#60A5FA',
    shadowColor: '#1565C0',
  },
  cardUrgent: {
    borderColor: '#F87171',
    backgroundColor: '#FEF2F2',
  },
  touchArea: {
    gap: 11,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  livePillCustomer: {
    backgroundColor: '#FFEDD5',
  },
  livePillPartner: {
    backgroundColor: '#DBEAFE',
  },
  dotWrap: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotPulse: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dotCore: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  liveTextCustomer: {
    color: '#C2410C',
  },
  liveTextPartner: {
    color: '#1E40AF',
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  stepBadgeCustomer: {
    backgroundColor: '#FED7AA',
  },
  stepBadgePartner: {
    backgroundColor: '#BFDBFE',
  },
  stepBadgeUrgent: {
    backgroundColor: '#FECACA',
  },
  stepBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  stepBadgeTextCustomer: {
    color: '#9A3412',
  },
  stepBadgeTextPartner: {
    color: '#1E3A8A',
  },
  stepBadgeTextUrgent: {
    color: '#991B1B',
  },
  orderCode: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  copyCol: {
    flex: 1,
    gap: 3,
  },
  headline: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 20,
  },
  serviceLine: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '600',
  },
  serviceStrong: {
    fontWeight: '800',
    color: '#0F172A',
  },
  metaLine: {
    fontSize: 12,
    color: '#475569',
  },
  metaStrong: {
    fontWeight: '700',
    color: '#1E293B',
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  addrText: {
    flex: 1,
    fontSize: 12,
    color: '#64748B',
  },
  ctaButton: {
    minHeight: 42,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  galleryWrap: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.25)',
  },
});
