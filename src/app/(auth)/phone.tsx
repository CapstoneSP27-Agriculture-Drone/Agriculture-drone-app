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
 *  - Màu sắc giữ nguyên theo palette gốc (primary #1565C0, tertiary #5C6BC0).
 */
import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';

import { useAuth, EntryDestination } from '../../stores/AuthContext';
import { ApiError } from '../../api/client';

// Logo cục bộ — tương đương ASSETS.logo trên web
const LOGO = require('../../../assets/logo/logo-transparent.png');

export default function PhoneScreen() {
  const { dest } = useLocalSearchParams<{ dest?: EntryDestination }>();
  const resolvedDest: EntryDestination = dest ?? 'customer';

  const { handlePhoneSubmit, setPendingOtp } = useAuth();

  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const isPartner = resolvedDest !== 'customer';

  // Regex chuẩn VN: 10 chữ số, bắt đầu bằng 0[3-9]
  const isValid = /^(0[3-9]\d{8})$/.test(phone.replace(/\s/g, ''));

  const title = isPartner ? 'Đăng nhập đối tác' : 'Đăng nhập khách hàng';
  const subtitle = isPartner
    ? 'Nhận đơn cứu hộ và quản lý công việc của bạn trên Fix&Go.'
    : 'Gọi thợ cứu hộ gần bạn nhanh chóng khi xe gặp sự cố.';

  // Màu nhấn phụ thuộc vào vai trò — giữ nguyên logic gốc
  const accentColor = isPartner ? COLORS.tertiary : COLORS.primary;

  const handleChangeText = (text: string) => {
    // Chỉ giữ chữ số, tối đa 11 ký tự — giống .replace(/\D/g, '').slice(0, 11) trên web
    setPhone(text.replace(/\D/g, '').slice(0, 11));
  };

  const handleSubmit = async () => {
    if (!isValid || sending) return;
    setSending(true);
    try {
      const result = await handlePhoneSubmit(phone.replace(/\s/g, ''));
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
        params: { phone: phone.replace(/\s/g, ''), dest: resolvedDest },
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
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.kav}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.inner}>

            {/* ── Header / Logo ── tương đương <section> trên web ────────── */}
            <View style={styles.header}>
              <View style={styles.logoWrap}>
                <Image
                  source={LOGO}
                  style={styles.logo}
                  resizeMode="contain"
                  accessibilityLabel="Fix&Go"
                />
              </View>
              {/* <h1> */}
              <Text style={styles.title}>{title}</Text>
              {/* <p> subtitle */}
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>

            {/* ── Form nhập số điện thoại ────────────────────────────────── */}
            <View style={styles.form}>
              {/* <label> */}
              <Text style={styles.label}>Số điện thoại</Text>

              {/*
                Input container — border đổi màu khi focus giống
                focus-within:border-primary / focus-within:border-tertiary trên web
              */}
              <View
                style={[
                  styles.inputWrapper,
                  isFocused
                    ? { borderColor: accentColor, borderWidth: 2 }
                    : {
                        borderColor: isPartner ? COLORS.tertiaryBorder : COLORS.primaryBorder,
                        borderWidth: 2,
                      },
                ]}
              >
                {/* Prefix "+84" — giống <span class="border-r"> trên web */}
                <View style={styles.prefixWrap}>
                  <Text style={styles.prefix}>+84</Text>
                </View>

                {/* <input type="tel"> → TextInput keyboardType="phone-pad" */}
                <TextInput
                  style={styles.textInput}
                  placeholder="090 123 4567"
                  placeholderTextColor={COLORS.onSurfaceVariantMuted}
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
                />
              </View>

              {/* <p id="phone-help"> */}
              <Text style={styles.hint}>
                Mã xác thực sẽ được gửi qua SMS hoặc Zalo.
              </Text>

              {/* ── Nút "Tiếp tục" — <button type="submit"> ─────────────────── */}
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
                    Tiếp tục →
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {/* ── Thẻ bảo mật — tương đương div "verified_user" trên web ── */}
            <View style={styles.securityCard}>
              <Text style={[styles.securityIcon, { color: accentColor }]}></Text>
              <View style={styles.securityText}>
                <Text style={styles.securityTitle}>Đăng nhập nhanh và an toàn</Text>
                <Text style={styles.securityBody}>
                  Số điện thoại của bạn được dùng để bảo vệ tài khoản.
                </Text>
              </View>
            </View>

            {/* ── Switch role — thay thẻ <a href={authPath(...)}> trên web ── */}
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

            {/* ── Terms ─────────────────────────────────────────────────────── */}
            <Text style={styles.terms}>
              Bằng cách tiếp tục, bạn đồng ý với điều khoản sử dụng của Fix&Go.
            </Text>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ── Màu sắc ──────────────────────────────────────────────────────────────────
// Giữ nguyên palette từ web: primary = blue (#1565C0), tertiary = indigo (#5C6BC0)
const COLORS = {
  primary: '#1565C0',
  primaryBorder: 'rgba(21, 101, 192, 0.25)',   // border-primary/25
  tertiary: '#5C6BC0',
  tertiaryBorder: 'rgba(92, 107, 192, 0.35)',  // border-tertiary/35
  white: '#FFFFFF',
  onSurface: '#1C1B1F',                         // text-on-surface
  onSurfaceVariant: '#49454F',                  // text-on-surface-variant
  onSurfaceVariantMuted: 'rgba(73, 69, 79, 0.50)',
  outlineVariant: 'rgba(121, 116, 126, 0.50)', // border-outline-variant/50
  surfaceContainerLow: '#F7F2FA',              // bg-surface-container-low
  submitDisabledBg: 'rgba(121, 116, 126, 0.60)', // bg-outline-variant/60
  submitDisabledText: '#49454F',
} as const;

// ── StyleSheet ────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  // Lớp ngoài cùng — thay bg-white min-h-screen
  safe: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  kav: {
    flex: 1,
  },
  // ScrollView content — thay px-6 pb-8
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  // Thay w-full max-w-[420px] flex-1 flex-col
  inner: {
    flex: 1,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },

  // ── Header ─────────────────────────────────────────────────────────────────
  // Thay: pt-safe mt-8 text-center
  header: {
    marginTop: 32,
    alignItems: 'center',
  },
  // Thay: mx-auto mb-7 flex items-center justify-center
  logoWrap: {
    marginBottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Thay: h-14 w-auto object-contain
  logo: {
    height: 56,
    width: 180,
  },
  // Thay: mt-3 font-headline-xl text-on-surface
  title: {
    marginTop: 12,
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.onSurface,
    textAlign: 'center',
    letterSpacing: 0.15,
  },
  // Thay: mt-3 font-body-md text-on-surface-variant max-w-[340px] mx-auto
  subtitle: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.onSurfaceVariant,
    textAlign: 'center',
    maxWidth: 320,
  },

  // ── Form ───────────────────────────────────────────────────────────────────
  // Thay: mt-10 flex flex-col gap-4
  form: {
    marginTop: 40,
    gap: 12,
  },
  // Thay: font-label-lg text-on-surface (<label>)
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.onSurface,
    letterSpacing: 0.1,
  },
  // Thay: flex items-center h-[68px] rounded-2xl border-2 bg-white
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    borderRadius: 16,
    backgroundColor: COLORS.white,
    overflow: 'hidden',
  },
  // Thay: pl-5 pr-4 font-label-lg text-on-surface border-r border-outline-variant/50
  prefixWrap: {
    paddingHorizontal: 20,
    borderRightWidth: 1,
    borderRightColor: COLORS.outlineVariant,
    height: '60%',
    justifyContent: 'center',
  },
  prefix: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  // Thay: h-full min-w-0 flex-1 px-4 rounded-r-2xl bg-transparent font-body-lg
  textInput: {
    flex: 1,
    paddingHorizontal: 16,
    fontSize: 17,
    color: COLORS.onSurface,
    height: '100%',
  },
  // Thay: font-body-sm text-on-surface-variant (hint)
  hint: {
    fontSize: 13,
    color: COLORS.onSurfaceVariant,
    lineHeight: 18,
  },

  // ── Nút submit ─────────────────────────────────────────────────────────────
  // Thay: mt-2 h-[58px] rounded-2xl font-label-lg text-white shadow-md bg-primary/bg-tertiary
  submitBtn: {
    marginTop: 8,
    height: 58,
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
    backgroundColor: COLORS.submitDisabledBg,
    shadowOpacity: 0,
    elevation: 0,
  },
  submitText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.white,
    letterSpacing: 0.5,
  },
  submitTextDisabled: {
    color: COLORS.submitDisabledText,
  },

  // ── Thẻ bảo mật ────────────────────────────────────────────────────────────
  // Thay: mt-8 rounded-2xl bg-surface-container-low p-4 flex items-start gap-3
  securityCard: {
    marginTop: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceContainerLow,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  securityIcon: {
    fontSize: 20,
    marginTop: 2,
  },
  securityText: {
    flex: 1,
    gap: 4,
  },
  // Thay: font-label-md text-on-surface
  securityTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  // Thay: mt-1 font-body-sm text-on-surface-variant
  securityBody: {
    fontSize: 13,
    color: COLORS.onSurfaceVariant,
    lineHeight: 18,
  },

  // ── Switch role ─────────────────────────────────────────────────────────────
  // Thay: mt-auto pt-10 text-center font-body-sm text-on-surface-variant
  switchRoleRow: {
    marginTop: 'auto',
    paddingTop: 40,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  switchRoleLabel: {
    fontSize: 13,
    color: COLORS.onSurfaceVariant,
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
