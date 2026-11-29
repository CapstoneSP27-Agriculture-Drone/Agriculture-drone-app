/**
 * OtpScreen: step 2 of sign-in (6-digit code). Same frame, colours and motion as PhoneScreen (see `src/ui/auth`).
 *
 * Behaviour is unchanged: the code submits itself as soon as the 6th digit is in, "resend" unlocks after 45 s, and the
 * dev-only code chip fills the field. What changed is how it feels: six boxes instead of one long field, a wrong code
 * is explained next to the boxes (they turn red and shake once) instead of in a toast at the top of the screen.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import Toast from 'react-native-toast-message';

import { ApiError } from '../../api/client';
import { AuthPalettes } from '../../constants/theme';
import { EntryDestination, useAuth } from '../../stores/AuthContext';
import { Reveal } from '../../ui/auth/Reveal';
import { Tap } from '../../ui/Tap';
import { UI } from '../../ui/tokens';
import { AuthShell } from '../../ui/auth/AuthShell';
import { FieldMessage } from '../../ui/auth/FieldMessage';
import { OtpBoxes } from '../../ui/auth/OtpBoxes';
import { PrimaryButton } from '../../ui/auth/PrimaryButton';

const CUSTOMER_LOGO = require('../../../assets/logo/logo-customer-transparent.png');
const PARTNER_LOGO = require('../../../assets/logo/logo-partner-transparent.png');

const OTP_LENGTH = 6;
const RESEND_SECONDS = 45;

/** Shown after the +84 prefix without the leading 0: "0933000170" -> "933 000 170" */
function formatPhone(raw: string): string {
  const c = raw.replace(/\D/g, '').replace(/^0/, '');
  return c.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

/** The server's wording is English; say what happened and what to do next in Vietnamese. */
function otpErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'INVALID_OTP') return 'Mã không đúng hoặc đã hết hạn. Hãy thử lại.';
    if (e.code === 'ACCOUNT_LOCKED') return 'Tài khoản này đang bị khóa. Vui lòng liên hệ Fix&Go để được hỗ trợ.';
    if (e.status === 0 || e.status >= 500) return 'Không kết nối được máy chủ. Vui lòng thử lại sau ít phút.';
  }
  return 'Không xác minh được mã. Vui lòng thử lại.';
}

export default function OtpScreen() {
  const { phone, dest } = useLocalSearchParams<{ phone: string; dest?: EntryDestination }>();
  const resolvedDest: EntryDestination = dest ?? 'customer';

  const { handleVerify, pendingOtp, handlePhoneSubmit, setPendingOtp } = useAuth();

  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_SECONDS);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const inputRef = useRef<TextInputInstance>(null);

  const isPartner = resolvedDest !== 'customer';
  const isComplete = pin.length === OTP_LENGTH;
  const palette = isPartner ? AuthPalettes.partner : AuthPalettes.customer;

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleChange = (next: string) => {
    setPin(next.replace(/\D/g, '').slice(0, OTP_LENGTH));
    // Typing again means the user is correcting the code: the red state and its message go away.
    if (errorMessage) setErrorMessage(null);
  };

  const handleSubmit = async () => {
    if (!isComplete || verifying || !pendingOtp) return;
    setVerifying(true);
    setErrorMessage(null);
    try {
      await handleVerify(pendingOtp.otpId, pin, resolvedDest);
    } catch (e) {
      setErrorMessage(otpErrorMessage(e));
      setFailedAttempts((n) => n + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setPin('');
      setTimeout(() => inputRef.current?.focus(), 100);
    } finally {
      setVerifying(false);
    }
  };

  // Submit by itself when the 6th digit arrives (typed, pasted or filled by the SMS suggestion).
  useEffect(() => {
    if (isComplete) void handleSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isComplete]);

  const handleResend = async () => {
    if (countdown > 0 || !phone) return;
    setResendLoading(true);
    setPin('');
    setErrorMessage(null);
    try {
      const result = await handlePhoneSubmit(phone);
      setPendingOtp(result);
      setCountdown(RESEND_SECONDS);
      if (result.devCode) {
        Toast.show({ type: 'info', text1: 'Đã gửi lại OTP', text2: `Dev code: ${result.devCode}`, visibilityTime: 8000 });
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

  const devCode = pendingOtp?.devCode ?? null;

  return (
    <AuthShell palette={palette} logo={isPartner ? PARTNER_LOGO : CUSTOMER_LOGO} onBack={() => router.back()} compact>
      <Reveal>
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
          {isPartner ? 'Xác minh tài khoản đối tác' : 'Xác minh tài khoản'}
        </Text>
        <Text style={styles.subtitle} maxFontSizeMultiplier={1.4}>
          Nhập mã 6 số đã gửi đến số điện thoại
        </Text>
        <Tap
          onPress={() => router.back()}
          style={[styles.phoneBadge, { backgroundColor: palette.soft }]}
          accessibilityLabel={`Số điện thoại +84 ${formatPhone(phone ?? '')}. Chạm để sửa số`}
          pressScale={0.98}
        >
          <Ionicons name="call" size={UI.icon.sm} color={palette.ink} accessible={false} />
          <Text style={styles.phoneBadgeText} maxFontSizeMultiplier={1.3}>
            +84 {formatPhone(phone ?? '')}
          </Text>
          <Ionicons name="create-outline" size={UI.icon.md - 2} color={palette.ink} accessible={false} />
        </Tap>
      </Reveal>

      <View style={styles.form}>
        <OtpBoxes
          value={pin}
          onChange={handleChange}
          length={OTP_LENGTH}
          palette={palette}
          error={!!errorMessage}
          busy={verifying}
          inputRef={inputRef}
          onSubmit={handleSubmit}
          shakeKey={failedAttempts}
        />

        {errorMessage ? (
          <FieldMessage kind="error">{errorMessage}</FieldMessage>
        ) : (
          <FieldMessage>Mã có hiệu lực trong 5 phút. Không chia sẻ mã này với người khác.</FieldMessage>
        )}

        {devCode ? (
          <Tap
            style={[styles.devChip, { borderColor: palette.cta }]}
            onPress={() => setPin(devCode.slice(0, OTP_LENGTH))}
            accessibilityLabel={`Điền mã thử nghiệm ${devCode}`}
            pressScale={0.98}
          >
            <Ionicons name="bug-outline" size={UI.icon.md - 2} color={palette.ink} accessible={false} />
            <Text style={[styles.devChipText, { color: palette.ink }]} maxFontSizeMultiplier={1.3}>
              Mã dev (chưa có SMS): <Text style={styles.devChipCode}>{devCode}</Text>
            </Text>
          </Tap>
        ) : null}

        <PrimaryButton
          label={isPartner ? 'Vào trang đối tác' : 'Vào Fix&Go'}
          loadingLabel="Đang xác minh…"
          palette={palette}
          enabled={isComplete}
          loading={verifying}
          onPress={handleSubmit}
        />
      </View>

      <View style={styles.resendSection}>
        {countdown > 0 ? (
          <Text style={styles.countdownText} maxFontSizeMultiplier={1.3}>
            Gửi lại mã sau <Text style={[styles.countdownValue, { color: palette.ink }]}>{countdown}s</Text>
          </Text>
        ) : (
          <Tap onPress={handleResend} disabled={resendLoading} style={styles.resendTap} accessibilityLabel="Gửi lại mã">
            {resendLoading ? (
              <ActivityIndicator color={palette.ink} size="small" />
            ) : (
              <>
                <Ionicons name="refresh" size={UI.icon.md} color={palette.ink} accessible={false} />
                <Text style={[styles.resendText, { color: palette.ink }]} maxFontSizeMultiplier={1.3}>
                  Gửi lại mã
                </Text>
              </>
            )}
          </Tap>
        )}
        <Tap onPress={() => router.back()} style={styles.changeTap} accessibilityRole="link">
          <Text style={styles.changeText} maxFontSizeMultiplier={1.3}>
            Dùng số điện thoại khác
          </Text>
        </Tap>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  title: { alignSelf: 'center', color: UI.color.text, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  subtitle: { alignSelf: 'center', color: UI.color.textMuted, fontSize: 15, lineHeight: 21, marginTop: 8, textAlign: 'center' },
  phoneBadge: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: UI.radius.pill,
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  phoneBadgeText: { color: UI.color.text, fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '700' },

  form: { gap: 14, marginTop: 28 },
  devChip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderCurve: 'continuous',
    borderRadius: UI.radius.md,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  devChipText: { fontSize: 13, fontWeight: '600' },
  devChipCode: { fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: 4 },

  resendSection: { alignItems: 'center', gap: 4, marginTop: 24 },
  countdownText: { color: UI.color.textMuted, fontSize: 14, minHeight: 44, textAlignVertical: 'center', paddingVertical: 12 },
  countdownValue: { fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '800' },
  resendTap: { alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 },
  resendText: { fontSize: 15, fontWeight: '700' },
  changeTap: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 },
  changeText: { color: UI.color.textMuted, fontSize: 14, textDecorationLine: 'underline' },
});
