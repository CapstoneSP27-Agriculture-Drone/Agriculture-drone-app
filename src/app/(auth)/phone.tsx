/**
 * PhoneScreen — Màn hình nhập số điện thoại.
 * Port từ AuthPhoneScreen.tsx (web/Tailwind) sang React Native (StyleSheet).
 *
 * Thay đổi chính so với web:
 *  - Loại bỏ hoàn toàn khối chọn Role (fieldset partner login).
 *  - div/main/section → View; h1/p/span → Text; input → TextInput; a/button → TouchableOpacity.
 *  - onChange → onChangeText; onSubmit form → onPress.
 *  - SafeAreaView (react-native-safe-area-context) tránh notch.
 *  - KeyboardAvoidingView + ScrollView để bàn phím không che input.
 *  - Điều hướng bằng expo-router (router.push / router.replace).
 *  - Màu sắc thay đổi theo luồng: khách hàng cam, đối tác xanh.
 */
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { setStatusBarStyle, StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Toast from 'react-native-toast-message';

import { useAuth, EntryDestination } from '../../stores/AuthContext';
import { ApiError } from '../../api/client';
import { AuthNeutralColors, AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';

// Logo cục bộ — tương đương ASSETS.logo trên web
const CUSTOMER_LOGO = require('../../../assets/logo/logo-customer-transparent.png');
const PARTNER_LOGO = require('../../../assets/logo/logo-partner-transparent.png');
type PartnerType = 'individual' | 'shop';

export default function PhoneScreen() {
  const layout = useResponsiveLayout();
  const { dest } = useLocalSearchParams<{ dest?: EntryDestination }>();
  const resolvedDest: EntryDestination = dest ?? 'customer';

  const { handlePhoneSubmit, setPendingOtp } = useAuth();

  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const isPartner = resolvedDest !== 'customer';
  const initialPartnerType: PartnerType =
    resolvedDest === 'shop' || resolvedDest === 'staff' ? 'shop' : 'individual';
  const [partnerType, setPartnerType] = useState<PartnerType>(initialPartnerType);

  // Ô nhập đã có tiền tố +84 nên chấp nhận cả 0933… lẫn 933…; BE nhận dạng nội địa 10 chữ số bắt đầu bằng 0[3-9].
  const localPhone = toLocalPhone(phone);
  const isValid = /^0[3-9]\d{8}$/.test(localPhone);

  const title = isPartner ? 'Đăng nhập đối tác' : 'Đăng nhập khách hàng';
  const subtitle = isPartner
    ? 'Nhận đơn cứu hộ và quản lý công việc của bạn trên Fix&Go.'
    : 'Gọi thợ cứu hộ gần bạn nhanh chóng khi xe gặp sự cố.';

  // Màu nhấn phụ thuộc vào vai trò: partner xanh, customer cam.
  const palette = isPartner ? AuthPalettes.partner : AuthPalettes.customer;
  const accentColor = palette.accent;
  const logoSource = isPartner ? PARTNER_LOGO : CUSTOMER_LOGO;
  const labelActive = phone.length > 0;
  const labelProgress = useSharedValue(labelActive ? 1 : 0);
  const screenOpacity = useSharedValue(Platform.OS === 'android' ? 0 : 1);

  useEffect(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle('auto');
  }, []);

  useEffect(() => {
    labelProgress.set(
      withTiming(labelActive ? 1 : 0, {
        duration: 180,
        easing: Easing.bezier(0.23, 1, 0.32, 1),
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [labelActive, labelProgress]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    screenOpacity.set(0);
    screenOpacity.set(
      withTiming(1, {
        duration: 560,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [resolvedDest, screenOpacity]);

  const floatingLabelStyle = useAnimatedStyle(() => {
    const progress = labelProgress.get();
    return {
      top: interpolate(progress, [0, 1], [21, 7]),
      transform: [{ scale: interpolate(progress, [0, 1], [1, 0.76]) }],
    };
  });

  const screenAnimatedStyle = useAnimatedStyle(() => ({
    opacity: screenOpacity.get(),
  }));

  const handleChangeText = (text: string) => {
    // Chỉ giữ chữ số, tối đa 11 ký tự — giống .replace(/\D/g, '').slice(0, 11) trên web
    setPhone(text.replace(/\D/g, '').slice(0, 11));
  };

  const handleSubmit = async () => {
    if (!isValid || sending) return;
    const nextDest: EntryDestination =
      resolvedDest === 'register'
        ? 'register'
        : !isPartner
          ? 'customer'
          : partnerType === 'shop'
            ? 'shop'
            : 'mechanic';
    setSending(true);
    try {
      const result = await handlePhoneSubmit(localPhone);
      setPendingOtp(result);
      // Dev mode: hiển thị OTP bằng Toast (tương đương ServerMessage trên web)
      if (result.devCode) {
        Toast.show({
          type: 'info',
          text1: 'Dev mode',
          text2: `Mã OTP: ${result.devCode}`,
          visibilityTime: 8000,
        });
      }
      router.push({
        pathname: '/(auth)/otp',
        params: { phone: localPhone, dest: nextDest },
      });
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Không gửi được mã OTP.';
      Toast.show({ type: 'error', text1: 'Lỗi', text2: msg });
    } finally {
      setSending(false);
    }
  };

  // Thay thế thẻ <a href={authPath(...)}> trên web
  const handleSwitchRole = () => {
    if (isPartner) {
      router.replace({ pathname: '/(auth)/phone', params: { dest: 'customer' } });
    } else {
      router.replace({ pathname: '/(auth)/phone', params: { dest: 'mechanic' } });
    }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: palette.accent }]}>
      <Animated.View style={[styles.screenContent, screenAnimatedStyle]}>
        <StatusBar style="light" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kav}
          keyboardVerticalOffset={0}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scroll}
            contentInsetAdjustmentBehavior="never"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.inner, layout.contentStyle]}>
            <View style={[styles.hero, { backgroundColor: palette.accent, paddingTop: layout.heroPadding, paddingHorizontal: layout.gutter }]}>
              <View style={[styles.heroOrb, { backgroundColor: palette.soft }]} />
              <View style={styles.logoPlate}>
                <Image
                  source={logoSource}
                  style={styles.heroLogo}
                  resizeMode="contain"
                  accessibilityLabel="Logo Fix&Go"
                />
              </View>
              <Text style={styles.heroEyebrow}>
                {isPartner ? 'FIX&GO · ĐỐI TÁC' : 'FIX&GO · KHÁCH HÀNG'}
              </Text>
              <Text style={styles.heroCaption}>
                {isPartner ? 'Nhận đơn cứu hộ nhanh chóng' : 'Cứu hộ xe máy khi bạn cần'}
              </Text>
            </View>

            <View style={[styles.sheet, { paddingHorizontal: layout.gutter + 4, paddingBottom: layout.bottomSpace + layout.insets.bottom }]}>
              <View style={styles.sheetHandle} />
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>

              {isPartner ? (
                <View style={styles.partnerPicker}>
                  <Text style={styles.partnerPickerLabel}>Bạn đăng nhập với tư cách</Text>
                  <View style={[styles.partnerOptions, { backgroundColor: palette.soft }]}>
                    <TouchableOpacity
                      style={[
                        styles.partnerOption,
                        partnerType === 'individual' && [
                          styles.partnerOptionSelected,
                          { borderColor: palette.accent },
                        ],
                      ]}
                      onPress={() => setPartnerType('individual')}
                      activeOpacity={0.8}
                      accessibilityRole="radio"
                      accessibilityLabel="Thợ cá nhân"
                      accessibilityState={{ selected: partnerType === 'individual' }}
                    >
                      <Ionicons
                        name="construct-outline"
                        size={22}
                        color={partnerType === 'individual' ? palette.accent : AuthNeutralColors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.partnerOptionText,
                          partnerType === 'individual' && { color: palette.accent },
                        ]}
                      >
                        Thợ cá nhân
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.partnerOption,
                        partnerType === 'shop' && [
                          styles.partnerOptionSelected,
                          { borderColor: palette.accent },
                        ],
                      ]}
                      onPress={() => setPartnerType('shop')}
                      activeOpacity={0.8}
                      accessibilityRole="radio"
                      accessibilityLabel="Tiệm sửa xe"
                      accessibilityState={{ selected: partnerType === 'shop' }}
                    >
                      <Ionicons
                        name="storefront-outline"
                        size={22}
                        color={partnerType === 'shop' ? palette.accent : AuthNeutralColors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.partnerOptionText,
                          partnerType === 'shop' && { color: palette.accent },
                        ]}
                      >
                        Tiệm sửa xe
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              <View style={[styles.form, { marginTop: layout.sectionGap * 2 }]}>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      borderColor: isFocused ? accentColor : palette.border,
                      borderWidth: isFocused ? 2 : 1.5,
                    },
                  ]}
                >
                  <View style={styles.prefixWrap}>
                    <Text style={styles.prefix}>+84</Text>
                  </View>

                  <View style={styles.inputField}>
                    <Animated.Text
                      pointerEvents="none"
                      style={[
                        styles.floatingLabel,
                        { color: isFocused ? accentColor : AuthNeutralColors.textSecondary },
                        floatingLabelStyle,
                      ]}
                    >
                      Số điện thoại
                    </Animated.Text>
                    <TextInput
                      style={styles.textInput}
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={handleChangeText}
                      onFocus={() => setIsFocused(true)}
                      onBlur={() => setIsFocused(false)}
                      maxLength={11}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={handleSubmit}
                      textContentType="telephoneNumber"
                      autoComplete="tel"
                      selectionColor={accentColor}
                      accessibilityLabel="Số điện thoại"
                    />
                  </View>

                  {phone.length > 0 ? (
                    <TouchableOpacity
                      style={styles.clearBtn}
                      onPress={() => setPhone('')}
                      accessibilityRole="button"
                      accessibilityLabel="Xóa số điện thoại"
                      hitSlop={8}
                    >
                      <Text style={styles.clearText}>×</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <Text style={styles.hint}>Mã xác thực sẽ được gửi qua SMS hoặc Zalo.</Text>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { shadowColor: accentColor },
                    isValid ? { backgroundColor: accentColor } : styles.submitBtnDisabled,
                  ]}
                  onPress={handleSubmit}
                  disabled={!isValid || sending}
                  activeOpacity={0.88}
                  accessibilityRole="button"
                  accessibilityLabel="Tiếp tục"
                  accessibilityState={{ disabled: !isValid || sending }}
                >
                  {sending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={[styles.submitText, !isValid && styles.submitTextDisabled]}>
                      Tiếp tục
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.switchRoleRow}>
                <Text style={styles.switchRoleLabel}>
                  {isPartner ? 'Bạn là khách hàng? ' : 'Bạn là thợ hoặc đối tác? '}
                </Text>
                <TouchableOpacity onPress={handleSwitchRole} accessibilityRole="link">
                  <Text style={[styles.switchRoleLink, { color: accentColor }]}>
                    {isPartner ? 'Đăng nhập khách hàng' : 'Đăng nhập đối tác'}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.terms}>
                Bằng cách tiếp tục, bạn đồng ý với điều khoản sử dụng của Fix&Go.
              </Text>
            </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </SafeAreaView>
  );
}

// ── StyleSheet ────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  // Lớp ngoài cùng — thay bg-white min-h-screen
  safe: {
    flex: 1,
    backgroundColor: AuthNeutralColors.white,
  },
  screenContent: {
    flex: 1,
  },
  kav: {
    flex: 1,
    backgroundColor: AuthNeutralColors.white,
  },
  scrollView: {
    flex: 1,
    backgroundColor: AuthNeutralColors.white,
  },
  // ScrollView content — thay px-6 pb-8
  scroll: {
    flexGrow: 1,
    backgroundColor: AuthNeutralColors.white,
    paddingBottom: 0,
  },
  // Width comes from the live viewport; grow without shrinking form content.
  inner: {
    flexGrow: 1,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: AuthNeutralColors.white,
  },

  // ── Hero phía trên ────────────────────────────────────────────────────────
  hero: {
    alignItems: 'center',
    overflow: 'hidden',
    paddingBottom: 62,
    paddingHorizontal: 24,
    paddingTop: 34,
    position: 'relative',
  },
  heroOrb: {
    borderRadius: 999,
    height: 250,
    opacity: 0.12,
    position: 'absolute',
    right: -92,
    top: -102,
    width: 250,
  },
  logoPlate: {
    alignItems: 'center',
    height: 82,
    justifyContent: 'center',
    paddingHorizontal: 14,
    width: 220,
  },
  heroLogo: {
    height: 68,
    width: 192,
  },
  heroEyebrow: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginTop: 22,
  },
  heroCaption: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
  sheet: {
    backgroundColor: AuthNeutralColors.white,
    borderCurve: 'continuous',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    flexGrow: 1,
    alignSelf: 'stretch',
    marginTop: -32,
    paddingBottom: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  sheetHandle: {
    alignSelf: 'center',
    backgroundColor: '#D7D9DE',
    borderRadius: 999,
    height: 4,
    marginBottom: 20,
    width: 42,
  },

  // Thay: mt-3 font-headline-xl text-on-surface
  title: {
    alignSelf: 'center',
    marginTop: 0,
    fontSize: 24,
    fontWeight: '700',
    color: AuthNeutralColors.text,
    textAlign: 'center',
    width: '100%',
    letterSpacing: 0.15,
  },
  // Thay: mt-3 font-body-md text-on-surface-variant max-w-[340px] mx-auto
  subtitle: {
    alignSelf: 'center',
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    color: AuthNeutralColors.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
    width: '100%',
  },

  // ── Lựa chọn loại đối tác ────────────────────────────────────────────────
  partnerPicker: {
    gap: 10,
    marginTop: 24,
  },
  partnerPickerLabel: {
    color: AuthNeutralColors.text,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  partnerOptions: {
    borderCurve: 'continuous',
    borderRadius: 18,
    flexDirection: 'row',
    gap: 8,
    padding: 4,
  },
  partnerOption: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderColor: 'transparent',
    borderRadius: 14,
    borderWidth: 1.5,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 68,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  partnerOptionSelected: {
    backgroundColor: AuthNeutralColors.white,
  },
  partnerOptionText: {
    flexShrink: 1,
    textAlign: 'center',
    color: AuthNeutralColors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },

  // ── Form ───────────────────────────────────────────────────────────────────
  // Thay: mt-10 flex flex-col gap-4
  form: {
    marginTop: 36,
    gap: 12,
  },
  // Thay: flex items-center h-[68px] rounded-2xl border-2 bg-white
  inputWrapper: {
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    borderRadius: 16,
    backgroundColor: AuthNeutralColors.white,
    overflow: 'hidden',
  },
  // Thay: pl-5 pr-4 font-label-lg text-on-surface border-r border-outline-variant/50
  prefixWrap: {
    paddingHorizontal: 20,
    borderRightWidth: 1,
    borderRightColor: AuthNeutralColors.outline,
    height: '60%',
    justifyContent: 'center',
  },
  prefix: {
    fontSize: 16,
    fontWeight: '600',
    color: AuthNeutralColors.text,
  },
  inputField: {
    flex: 1,
    height: '100%',
    justifyContent: 'center',
    position: 'relative',
  },
  floatingLabel: {
    backgroundColor: AuthNeutralColors.white,
    fontSize: 17,
    left: 14,
    lineHeight: 22,
    paddingHorizontal: 4,
    position: 'absolute',
    transformOrigin: 'left center',
    zIndex: 2,
  },
  // h-full min-w-0 flex-1 px-4 rounded-r-2xl bg-transparent font-body-lg
  textInput: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    flex: 1,
    height: '100%',
    outlineColor: 'transparent',
    outlineStyle: 'solid',
    outlineWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 13,
    fontSize: 17,
    color: AuthNeutralColors.text,
  },
  clearBtn: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    marginRight: 6,
    width: 44,
  },
  clearText: {
    color: '#5F6B7A',
    fontSize: 28,
    fontWeight: '300',
    lineHeight: 30,
  },
  // Thay: font-body-sm text-on-surface-variant (hint)
  hint: {
    fontSize: 13,
    color: AuthNeutralColors.textSecondary,
    lineHeight: 18,
  },

  // ── Nút submit ─────────────────────────────────────────────────────────────
  // Thay: mt-2 h-[58px] rounded-2xl font-label-lg text-white shadow-md bg-primary/bg-tertiary
  submitBtn: {
    marginTop: 8,
    minHeight: 58,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  // Thay: bg-outline-variant/60 cursor-not-allowed shadow-none
  submitBtnDisabled: {
    backgroundColor: AuthNeutralColors.disabledBackground,
    shadowOpacity: 0,
    elevation: 0,
  },
  submitText: {
    fontSize: 16,
    fontWeight: '700',
    color: AuthNeutralColors.white,
    letterSpacing: 0.5,
  },
  submitTextDisabled: {
    color: AuthNeutralColors.disabledText,
  },

  // ── Switch role ─────────────────────────────────────────────────────────────
  // Thay: mt-auto pt-10 text-center font-body-sm text-on-surface-variant
  switchRoleRow: {
    marginTop: 28,
    paddingTop: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  switchRoleLabel: {
    fontSize: 13,
    color: AuthNeutralColors.textSecondary,
  },
  // Thay: font-label-md underline underline-offset-4
  switchRoleLink: {
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },

  // ── Terms ───────────────────────────────────────────────────────────────────
  // Thay: mt-5 text-center font-body-sm text-on-surface-variant/70
  terms: {
    marginTop: 20,
    textAlign: 'center',
    fontSize: 12,
    color: 'rgba(73, 69, 79, 0.70)',
    lineHeight: 17,
    paddingBottom: 8,
  },
});

/** "933000170" | "0933000170" | "84933000170" -> "0933000170" (digits only). */
function toLocalPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length === 11) return `0${digits.slice(2)}`;
  return digits.startsWith('0') ? digits : `0${digits}`;
}
