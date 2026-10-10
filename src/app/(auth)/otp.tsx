/**
 * OtpScreen — Màn hình nhập mã xác thực (OTP).
 * Port từ AuthOtpScreen.tsx (web/Tailwind) sang React Native (StyleSheet).
 *
 * Thay đổi chính so với web:
 *  - <input maxLength={6}> → single TextInput với maxLength={6} (UX nhanh, không chia ô).
 *  - onSubmit form → onPress + auto-submit khi đủ 6 số (giữ nguyên logic web).
 *  - Countdown 45s gửi lại — dùng useEffect + setTimeout (y hệt web).
 *  - devCode → TouchableOpacity tự điền mã (thay button dev trên web).
 *  - SafeAreaView (react-native-safe-area-context) tránh notch/home indicator.
 *  - KeyboardAvoidingView + ScrollView để bàn phím không che input.
 *  - Màu sắc thay đổi theo luồng: khách hàng cam, đối tác xanh.
 *  - Điều hướng: router.back() thay onBack(); router không dùng authPath().
 */
import { useEffect, useRef, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';

import { useAuth, EntryDestination } from '../../stores/AuthContext';
import { ApiError } from '../../api/client';
import { AuthNeutralColors, AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';

// Logo cục bộ — giống PhoneScreen
const LOGO = require('../../../assets/logo/logo-transparent.png');

const OTP_LENGTH = 6;
const RESEND_SECONDS = 45;

/** Hiển thị sau tiền tố +84, không kèm số 0 đầu: "0933000170" -> "933 000 170" */
function formatPhone(raw: string): string {
  const c = raw.replace(/\D/g, '').replace(/^0/, '');
  return c.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

export default function OtpScreen() {
  const layout = useResponsiveLayout();
  const { phone, dest } = useLocalSearchParams<{ phone: string; dest?: EntryDestination }>();
  const resolvedDest: EntryDestination = dest ?? 'customer';

  const { handleVerify, pendingOtp, handlePhoneSubmit, setPendingOtp } = useAuth();

  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_SECONDS);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const isPartner = resolvedDest !== 'customer';
  const isComplete = pin.length === OTP_LENGTH;
  const palette = isPartner ? AuthPalettes.partner : AuthPalettes.customer;
  const accentColor = palette.accent;

  // ── Countdown gửi lại — y hệt useEffect trên web ─────────────────────────
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleChangeText = (text: string) => {
    // Chỉ giữ chữ số, tối đa OTP_LENGTH ký tự
    setPin(text.replace(/\D/g, '').slice(0, OTP_LENGTH));
  };

  const handleSubmit = async () => {
    if (!isComplete || verifying || !pendingOtp) return;
    setVerifying(true);
    try {
      await handleVerify(pendingOtp.otpId, pin, resolvedDest);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Mã không đúng hoặc đã hết hạn.';
      Toast.show({ type: 'error', text1: 'Xác minh thất bại', text2: msg });
      setPin('');
      // Focus lại input sau khi lỗi
      setTimeout(() => inputRef.current?.focus(), 100);
    } finally {
      setVerifying(false);
    }
  };

  // ── Auto-submit khi đủ 6 số — giống useEffect([isComplete]) trên web ─────
  useEffect(() => {
    if (isComplete) void handleSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isComplete]);

  const handleResend = async () => {
    if (countdown > 0 || !phone) return;
    setResendLoading(true);
    setPin('');
    try {
      const result = await handlePhoneSubmit(phone);
      setPendingOtp(result);
      setCountdown(RESEND_SECONDS);
      if (result.devCode) {
        Toast.show({
          type: 'info',
          text1: 'Đã gửi lại OTP',
          text2: `Dev code: ${result.devCode}`,
          visibilityTime: 8000,
        });
      } else {
        Toast.show({ type: 'success', text1: 'Đã gửi lại OTP', text2: `Kiểm tra SMS số ${phone}` });
      }
      setTimeout(() => inputRef.current?.focus(), 100);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Không gửi lại được mã.';
      Toast.show({ type: 'error', text1: 'Lỗi', text2: msg });
    } finally {
      setResendLoading(false);
    }
  };

  const heading = isPartner ? 'Xác minh tài khoản đối tác' : 'Xác minh tài khoản';
  const buttonLabel = isPartner ? 'Vào trang đối tác' : 'Vào Fix&Go';

  // devCode từ pendingOtp (tương đương prop devCode trên web)
  const devCode = pendingOtp?.devCode ?? null;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.kav}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, layout.paddedContentStyle]}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.inner}>

            {/* ── Header — nút back + khoảng trống cân đối (giống web) ─────── */}
            <View style={styles.header}>
              <TouchableOpacity
                onPress={() => router.back()}
                style={styles.backBtn}
                accessibilityLabel="Đổi số điện thoại"
                accessibilityRole="button"
              >
                {/* ← thay material-symbols arrow_back */}
                <Text style={styles.backIcon}>←</Text>
              </TouchableOpacity>
              {/* Spacer phải — giữ backBtn không lệch */}
              <View style={styles.backSpacer} />
            </View>

            {/* ── Section trên: logo + tiêu đề + số điện thoại ─────────────── */}
            <View style={[styles.heroSection, { marginTop: layout.isShort ? 16 : 32 }]}>
              <View style={styles.logoWrap}>
                <Image
                  source={LOGO}
                  style={styles.logo}
                  resizeMode="contain"
                  accessibilityLabel="Fix&Go"
                />
              </View>

              {/* <h1> */}
              <Text style={styles.title}>{heading}</Text>

              {/* <p> mô tả */}
              <Text style={styles.subtitle}>
                Nhập mã 6 số đã gửi đến số điện thoại
              </Text>

              {/* Badge số điện thoại + nút sửa — giống div rounded-full trên web */}
              <View style={[styles.phoneBadge, { backgroundColor: palette.soft }]}>
                <Text style={styles.phoneBadgeText}>+84 {formatPhone(phone ?? '')}</Text>
                <TouchableOpacity
                  onPress={() => router.back()}
                  accessibilityLabel="Sửa số điện thoại"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  {/* Thay material-symbols edit */}
                  <Ionicons name="create-outline" size={18} color={accentColor} accessible={false} />
                </TouchableOpacity>
              </View>
            </View>

            {/* ── Form nhập mã ───────────────────────────────────────────────── */}
            <View style={[styles.form, { marginTop: layout.sectionGap * 2 }]}>
              {/* <label> */}
              <Text style={styles.label}>Mã xác thực</Text>

              {/*
                <input id="otp" type="text" inputMode="numeric" maxLength={6}>
                → TextInput keyboardType="number-pad" maxLength={6}
                Border đổi màu khi focus (focus-within trên web → onFocus/onBlur)
              */}
              <TextInput
                ref={inputRef}
                style={[
                  styles.otpInput,
                  isFocused
                    ? { borderColor: accentColor, borderWidth: 2 }
                    : {
                        borderColor: palette.border,
                        borderWidth: 2,
                      },
                ]}
                value={pin}
                onChangeText={handleChangeText}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                placeholder="000000"
                placeholderTextColor={AuthNeutralColors.placeholder}
                keyboardType="number-pad"
                maxLength={OTP_LENGTH}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                // Căn giữa + tracking rộng — tương đương tracking-[0.55em] trên web
                textAlign="center"
              />

              {/* <p id="otp-help"> */}
              <Text style={styles.hint}>
                Mã có hiệu lực trong 5 phút. Không chia sẻ mã này với người khác.
              </Text>

              {/* Nút devCode — chỉ xuất hiện trong môi trường dev ──────────── */}
              {devCode ? (
                <TouchableOpacity
                  style={[styles.devBtn, { backgroundColor: palette.muted }]}
                  onPress={() => setPin(devCode.slice(0, OTP_LENGTH))}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.devBtnText, { color: accentColor }]}>
                    Mã dev (chưa có SMS):{' '}
                    <Text style={styles.devBtnCode}>{devCode}</Text>
                  </Text>
                </TouchableOpacity>
              ) : null}

              {/* ── Nút submit chính ─────────────────────────────────────────── */}
              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { shadowColor: accentColor },
                  isComplete ? { backgroundColor: accentColor } : styles.submitBtnDisabled,
                ]}
                onPress={handleSubmit}
                disabled={!isComplete || verifying}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel={buttonLabel}
                accessibilityState={{ disabled: !isComplete || verifying }}
              >
                {verifying ? (
                  <>
                    <ActivityIndicator color="#FFFFFF" size="small" />
                    <Text style={[styles.submitText, { marginLeft: 8 }]}>Đang xác minh…</Text>
                  </>
                ) : (
                  <Text style={[styles.submitText, !isComplete && styles.submitTextDisabled]}>
                    {buttonLabel} →
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {/* ── Khu vực resend + đổi số ────────────────────────────────────── */}
            <View style={styles.resendSection}>
              {/* Countdown hoặc nút gửi lại */}
              {countdown > 0 ? (
                <Text style={styles.countdownText}>
                  Gửi lại mã sau{' '}
                  <Text style={[styles.countdownHighlight, { color: accentColor }]}>
                    {countdown}s
                  </Text>
                </Text>
              ) : (
                <TouchableOpacity onPress={handleResend} disabled={resendLoading}>
                  {resendLoading ? (
                    <ActivityIndicator color={accentColor} size="small" />
                  ) : (
                    <Text style={[styles.resendLink, { color: accentColor }]}>
                      Gửi lại mã
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              {/* Nút đổi số điện thoại */}
              <TouchableOpacity onPress={() => router.back()}>
                <Text style={styles.changePhoneLink}>Dùng số điện thoại khác</Text>
              </TouchableOpacity>
            </View>

            {/* ── Footer note ─────────────────────────────────────────────────── */}
            <Text style={styles.footerNote}>
              Nếu bạn không nhận được mã, vui lòng kiểm tra lại số điện thoại hoặc thử gửi lại.
            </Text>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ── Neutral auth colors live in constants/theme.ts ───────────────────────────

// ── StyleSheet ────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  // ── Bố cục ngoài ────────────────────────────────────────────────────────────
  safe: {
    flex: 1,
    backgroundColor: AuthNeutralColors.white,
  },
  kav: { flex: 1 },
  // Thay: px-6 pb-8 flex flex-col items-center
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  // Follow the padded viewport width instead of a fixed phone width.
  inner: {
    width: '100%',
    alignSelf: 'center',
  },

  // ── Header (back button) ────────────────────────────────────────────────────
  // Thay: pt-safe pt-6 flex items-center justify-between
  header: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  // Thay: w-11 h-11 -ml-2 rounded-full flex items-center justify-center
  backBtn: {
    width: 44,
    height: 44,
    marginLeft: -8,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Thay material-symbols arrow_back
  backIcon: {
    fontSize: 22,
    color: AuthNeutralColors.text,
    fontWeight: '600',
  },
  // Thay: <div className="w-11" aria-hidden="true" />
  backSpacer: { width: 44 },

  // ── Hero section ────────────────────────────────────────────────────────────
  // Thay: mt-12 text-center
  heroSection: {
    marginTop: 48,
    alignItems: 'center',
  },
  // Thay: mx-auto mb-5 flex items-center justify-center
  logoWrap: {
    marginBottom: 20,
    alignItems: 'center',
  },
  // Thay: h-14 w-auto object-contain
  logo: {
    height: 56,
    width: 180,
  },
  // Thay: font-headline-xl text-on-surface
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: AuthNeutralColors.text,
    textAlign: 'center',
    letterSpacing: 0.15,
  },
  // Thay: mt-3 font-body-md text-on-surface-variant max-w-[340px] mx-auto
  subtitle: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    color: AuthNeutralColors.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  // Thay: mt-2 inline-flex items-center gap-2 rounded-full bg-surface-container-low px-4 py-2
  phoneBadge: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    backgroundColor: AuthNeutralColors.white,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  // Thay: font-label-lg text-on-surface
  phoneBadgeText: {
    fontSize: 15,
    fontWeight: '600',
    color: AuthNeutralColors.text,
  },
  // Thay: material-symbols edit text-[18px] text-primary/tertiary
  editIcon: {
    fontSize: 18,
    fontWeight: '700',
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
    color: AuthNeutralColors.text,
    letterSpacing: 0.1,
  },
  /*
   * Thay: input h-[68px] w-full rounded-2xl border-2 bg-white text-center
   *       font-data-metric-md tracking-[0.55em]
   */
  otpInput: {
    height: 68,
    borderRadius: 16,
    backgroundColor: AuthNeutralColors.white,
    fontSize: 28,
    fontWeight: '700',
    color: AuthNeutralColors.text,
    letterSpacing: 12,       // tương đương tracking-[0.55em] — giúp phân biệt từng chữ số
    paddingLeft: 16,         // bù lại letter-spacing để căn giữa trực quan
  },
  // Thay: font-body-sm text-on-surface-variant (hint)
  hint: {
    fontSize: 13,
    color: AuthNeutralColors.textSecondary,
    lineHeight: 18,
  },

  // ── Nút devCode ──────────────────────────────────────────────────────────────
  // Thay: rounded-xl bg-tertiary-container/15 text-tertiary px-4 py-3 text-left font-body-sm
  devBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  devBtnText: {
    fontSize: 13,
  },
  // Thay: <strong class="font-label-lg tracking-widest">
  devBtnCode: {
    fontWeight: '700',
    fontSize: 15,
    letterSpacing: 6,
  },

  // ── Nút submit ─────────────────────────────────────────────────────────────
  // Thay: mt-2 h-[58px] rounded-2xl font-label-lg text-white shadow-md bg-primary/tertiary
  submitBtn: {
    marginTop: 8,
    minHeight: 58,
    paddingVertical: 14,
    borderRadius: 16,
    flexDirection: 'row',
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

  // ── Resend section ─────────────────────────────────────────────────────────
  // Thay: mt-8 flex flex-col items-center gap-3 text-center
  resendSection: {
    marginTop: 32,
    alignItems: 'center',
    gap: 12,
  },
  // Thay: font-body-sm text-on-surface-variant "Gửi lại mã sau Xs"
  countdownText: {
    fontSize: 13,
    color: AuthNeutralColors.textSecondary,
  },
  // Thay: <strong class="font-label-md text-primary/tertiary">
  countdownHighlight: {
    fontWeight: '700',
    fontSize: 14,
  },
  // Thay: font-label-md underline underline-offset-4 text-primary/tertiary
  resendLink: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  // Thay: font-body-sm text-on-surface-variant underline underline-offset-4
  changePhoneLink: {
    fontSize: 13,
    color: AuthNeutralColors.textSecondary,
    textDecorationLine: 'underline',
  },

  // ── Footer ─────────────────────────────────────────────────────────────────
  // Thay: mt-auto pt-10 text-center font-body-sm text-on-surface-variant/70
  footerNote: {
    marginTop: 24,
    paddingTop: 0,
    textAlign: 'center',
    fontSize: 12,
    color: 'rgba(73, 69, 79, 0.70)',
    lineHeight: 17,
    paddingBottom: 8,
  },
});
