import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { Button, HelperText, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchMyUser } from '../../api/user';
import { AuthBackgroundVideo } from '../../features/auth/components/AuthBackgroundVideo';
import {
  mapSupabaseAuthError,
  OTP_LENGTH,
  OTP_RESEND_COOLDOWN_SECONDS,
} from '../../features/auth/schema';
import { supabase } from '../../lib/supabase';
import { toast } from '../../ui/feedback';

const ACCENT_COLOR = '#0F766E';
const ACCENT_LINK_LIGHT = '#2DD4BF';

export default function VerifyOtpScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    email?: string | string[];
    mode?: string | string[];
    signupRole?: string | string[];
  }>();
  const rawEmail = Array.isArray(params.email) ? params.email[0] : params.email;
  const email = (rawEmail ?? '').trim().toLowerCase();
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const mode = rawMode === 'register' ? 'register' : 'login';
  const rawRole = Array.isArray(params.signupRole) ? params.signupRole[0] : params.signupRole;
  const signupRole = rawRole === 'PARTNER' ? 'PARTNER' : 'FARMER';

  const inputRef = useRef<ComponentRef<typeof RNTextInput>>(null);
  const [otpCode, setOtpCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(OTP_RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleChangeOtp = (text: string) => {
    const digitsOnly = text.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setOtpCode(digitsOnly);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleVerify = async () => {
    if (!email) {
      setErrorMessage('Thiếu địa chỉ email. Vui lòng quay lại và nhập lại email.');
      return;
    }
    if (otpCode.length !== OTP_LENGTH || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: otpCode,
        type: 'email',
      });

      if (error) {
        const friendly = mapSupabaseAuthError(error);
        setErrorMessage(friendly);
        toast.error('Xác thực thất bại', friendly);
        return;
      }

      if (data.session) {
        let needsOnboardingKyc = false;
        try {
          const me = await fetchMyUser();
          queryClient.setQueryData(['user-me'], me);
          await queryClient.invalidateQueries({ queryKey: ['partner-me'] });

          if (mode === 'register' && me.role !== 'ADMIN' && me.role !== signupRole) {
            const existingRoleLabel = me.role === 'PARTNER' ? 'Phi công' : 'Khách hàng';
            toast.info(
              'Email đã có tài khoản',
              `Email này thuộc tài khoản ${existingRoleLabel}. Hệ thống sẽ đăng nhập vào tài khoản hiện có.`,
            );
          }
          if (
            me.role !== 'ADMIN' &&
            (me.kycStatus === 'UNSUBMITTED' || me.kycStatus === 'RETRY_REQUIRED')
          ) {
            needsOnboardingKyc = true;
          }
        } catch {
          // Session is active; user profile can still load lazily on tabs.
        }
        if (needsOnboardingKyc) {
          toast.success(
            'Xác thực email thành công',
            'Hoàn tất xác thực CCCD để bắt đầu sử dụng ứng dụng.',
          );
          router.replace('/kyc?onboarding=1' as never);
        } else {
          toast.success('Đăng nhập thành công', `Chào mừng ${email}.`);
          router.replace('/(tabs)');
        }
      } else {
        const fallback = 'Không nhận được phiên đăng nhập. Vui lòng thử lại.';
        setErrorMessage(fallback);
      }
    } catch {
      const msg = 'Không thể kết nối máy chủ xác thực. Thử lại sau.';
      setErrorMessage(msg);
      toast.error('Lỗi kết nối', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email || cooldown > 0 || isResending) return;

    setIsResending(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options:
          mode === 'register'
            ? {
                shouldCreateUser: true,
                data: { signup_role: signupRole },
              }
            : {
                shouldCreateUser: false,
              },
      });

      if (error) {
        const friendly = mapSupabaseAuthError(error);
        toast.error('Không thể gửi lại mã', friendly);
        return;
      }

      setOtpCode('');
      setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      toast.success('Đã gửi lại mã xác nhận', `Kiểm tra hộp thư ${email}.`);
      inputRef.current?.focus();
    } catch {
      toast.error('Lỗi kết nối', 'Không thể gửi lại mã lúc này.');
    } finally {
      setIsResending(false);
    }
  };

  const isVerifyDisabled = otpCode.length !== OTP_LENGTH || isSubmitting;
  const isResendDisabled = cooldown > 0 || isResending;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <AuthBackgroundVideo />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.headerBar}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            style={({ pressed }) => [
              styles.backButton,
              pressed ? styles.pressedOpacity : null,
            ]}
          >
            <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
          </Pressable>
        </View>

        <KeyboardAvoidingView
          style={styles.keyboardView}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 12}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={styles.topSection}>
              <Text variant="headlineMedium" style={styles.title}>
                Nhập mã xác nhận
              </Text>
              <Text variant="bodyLarge" style={styles.subtitle}>
                Mã OTP 6 chữ số đã được gửi tới{' '}
                <Text style={styles.emailHighlight}>{email || 'email của bạn'}</Text>
              </Text>

              {/* 6-digit OTP boxes backed by a hidden/overlaid number-pad TextInput */}
              <View style={styles.otpWrapper}>
                <Pressable
                  onPress={() => inputRef.current?.focus()}
                  style={styles.otpBoxesRow}
                  accessibilityRole="button"
                  accessibilityLabel="Nhập mã OTP 6 chữ số"
                >
                  {Array.from({ length: OTP_LENGTH }).map((_, index) => {
                    const digit = otpCode[index] ?? '';
                    const isActive =
                      index === otpCode.length ||
                      (otpCode.length === OTP_LENGTH && index === OTP_LENGTH - 1);

                    return (
                      <View
                        key={index}
                        style={[
                          styles.otpBox,
                          isActive ? styles.otpBoxActive : null,
                          errorMessage ? styles.otpBoxError : null,
                        ]}
                      >
                        <Text style={styles.otpDigit}>{digit}</Text>
                      </View>
                    );
                  })}
                </Pressable>

                <RNTextInput
                  ref={inputRef}
                  value={otpCode}
                  onChangeText={handleChangeOtp}
                  keyboardType="number-pad"
                  maxLength={OTP_LENGTH}
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  autoFocus
                  caretHidden
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleVerify();
                  }}
                  style={styles.hiddenInput}
                  accessibilityLabel="Mã xác nhận OTP 6 chữ số"
                />
              </View>

              {errorMessage ? (
                <HelperText type="error" visible style={styles.errorText}>
                  {errorMessage}
                </HelperText>
              ) : null}

              <Button
                mode="contained"
                onPress={() => {
                  void handleVerify();
                }}
                loading={isSubmitting}
                disabled={isVerifyDisabled}
                buttonColor={ACCENT_COLOR}
                textColor="#FFFFFF"
                theme={{
                  colors: {
                    surfaceDisabled: 'rgba(100,193,185,0.52)',
                    onSurfaceDisabled: 'rgba(255, 255, 255, 0.78)',
                  },
                }}
                style={[
                  styles.submitButton,
                  isVerifyDisabled ? styles.submitButtonDisabled : null,
                ]}
                contentStyle={styles.submitButtonContent}
                labelStyle={styles.submitButtonLabel}
              >
                Xác nhận
              </Button>

              <View style={styles.resendRow}>
                <Text style={styles.resendPrompt}>Chưa nhận được mã?</Text>
                <Pressable
                  onPress={() => {
                    void handleResend();
                  }}
                  disabled={isResendDisabled}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Gửi lại mã xác nhận"
                  style={({ pressed }) => [
                    styles.resendButton,
                    pressed && !isResendDisabled ? styles.pressedOpacity : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.resendText,
                      isResendDisabled ? styles.resendTextDisabled : null,
                    ]}
                  >
                    {isResending
                      ? 'Đang gửi...'
                      : cooldown > 0
                        ? `Gửi lại mã (${cooldown}s)`
                        : 'Gửi lại mã'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#1B3B2B',
  },
  safeArea: {
    flex: 1,
  },
  headerBar: {
    paddingHorizontal: 12,
    paddingTop: 4,
    height: 48,
    justifyContent: 'center',
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 24,
  },
  topSection: {
    width: '100%',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 10,
  },
  emailHighlight: {
    color: ACCENT_LINK_LIGHT,
    fontWeight: '700',
  },
  otpWrapper: {
    marginTop: 32,
    position: 'relative',
  },
  otpBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  otpBox: {
    flex: 1,
    height: 56,
    borderRadius: 8,
    backgroundColor: 'rgba(157,159,168,0.62)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxActive: {
    borderColor: ACCENT_LINK_LIGHT,
    borderWidth: 2,
    backgroundColor: 'rgba(15, 118, 110, 0.35)',
  },
  otpBoxError: {
    borderColor: '#F87171',
  },
  otpDigit: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0.01,
    width: '100%',
    height: 56,
  },
  errorText: {
    color: '#FECACA',
    fontSize: 13,
    paddingHorizontal: 2,
    marginTop: 6,
  },
  submitButton: {
    marginTop: 24,
    borderRadius: 6,
  },
  submitButtonDisabled: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  submitButtonContent: {
    height: 48,
  },
  submitButtonLabel: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
  },
  resendPrompt: {
    color: 'rgba(255, 255, 255, 0.84)',
    fontSize: 14,
  },
  resendButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  resendText: {
    color: ACCENT_LINK_LIGHT,
    fontSize: 14,
    fontWeight: '700',
  },
  resendTextDisabled: {
    color: 'rgba(255, 255, 255, 0.55)',
    fontWeight: '500',
  },
  pressedOpacity: {
    opacity: 0.72,
  },
});
