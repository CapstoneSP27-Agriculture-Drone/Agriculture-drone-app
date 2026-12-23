import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';

import { fetchMyUser } from '../../api/user';
import { AuthBackgroundVideo } from '../../features/auth/components/AuthBackgroundVideo';
import { verifyOtpSchema, type VerifyOtpFormValues } from '../../features/auth/schema';
import { supabase } from '../../lib/supabase';

const ACCENT_COLOR = '#0F766E';
const ACCENT_LINK_LIGHT = '#2DD4BF';

export default function VerifyOtpScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ mode?: string; target?: string }>();
  const mode = params.mode === 'email' ? 'email' : 'phone';
  const target = typeof params.target === 'string' ? params.target : '';

  const [cooldown, setCooldown] = useState(60);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyOtpFormValues>({
    resolver: zodResolver(verifyOtpSchema),
    defaultValues: { token: '' },
  });

  const onVerify = async (values: VerifyOtpFormValues) => {
    const token = values.token.trim();
    const response =
      mode === 'phone'
        ? await supabase.auth.verifyOtp({ phone: target, token, type: 'sms' })
        : await supabase.auth.verifyOtp({ email: target, token, type: 'email' });

    if (response.error) {
      Toast.show({
        type: 'error',
        text1: 'Mã OTP không hợp lệ hoặc đã hết hạn',
        text2: response.error.message,
      });
      return;
    }

    try {
      const me = await fetchMyUser();
      queryClient.setQueryData(['user-me'], me);
      await queryClient.invalidateQueries({ queryKey: ['partner-me'] });
      Toast.show({
        type: 'success',
        text1: 'Đăng nhập thành công',
        text2:
          me.kycStatus === 'APPROVED'
            ? `Xin chào ${me.fullName ?? target}`
            : 'Hãy hoàn tất xác thực KYC để mở khóa đầy đủ chức năng.',
      });
    } catch {
      Toast.show({
        type: 'success',
        text1: 'Đã xác thực phiên đăng nhập',
      });
    }

    router.replace('/(tabs)/profile');
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending || !target) return;
    try {
      setResending(true);
      const { error } =
        mode === 'phone'
          ? await supabase.auth.signInWithOtp({ phone: target, options: { shouldCreateUser: true } })
          : await supabase.auth.signInWithOtp({ email: target, options: { shouldCreateUser: true } });

      if (error) {
        Toast.show({ type: 'error', text1: 'Gửi lại OTP thất bại', text2: error.message });
        return;
      }
      setCooldown(60);
      Toast.show({ type: 'success', text1: 'Đã gửi lại mã OTP mới' });
    } finally {
      setResending(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <AuthBackgroundVideo />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View>
              <Pressable
                onPress={() => router.back()}
                style={styles.backBtn}
                accessibilityRole="button"
                accessibilityLabel="Quay lại"
              >
                <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
              </Pressable>

              <Text variant="headlineMedium" style={styles.title}>
                Nhập mã xác thực OTP
              </Text>
              <Text variant="bodyLarge" style={styles.subtitle}>
                Mã OTP đã được gửi tới{' '}
                <Text style={styles.targetHighlight}>{target || 'tài khoản của bạn'}</Text>
              </Text>

              <View style={styles.formBlock}>
                <Controller
                  control={control}
                  name="token"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      placeholder="Nhập mã 6 chữ số"
                      placeholderTextColor="rgba(255, 255, 255, 0.68)"
                      textColor="#FFFFFF"
                      cursorColor="#FFFFFF"
                      selectionColor={ACCENT_LINK_LIGHT}
                      mode="flat"
                      underlineColor="transparent"
                      activeUnderlineColor="transparent"
                      keyboardType="number-pad"
                      maxLength={8}
                      returnKeyType="done"
                      onSubmitEditing={() => {
                        void handleSubmit(onVerify)();
                      }}
                      style={[styles.otpInput, errors.token ? styles.otpInputError : null]}
                      contentStyle={styles.otpInputContent}
                    />
                  )}
                />

                {errors.token?.message ? (
                  <HelperText type="error" visible style={styles.errorText}>
                    {errors.token.message}
                  </HelperText>
                ) : null}

                <Button
                  mode="contained"
                  onPress={() => {
                    void handleSubmit(onVerify)();
                  }}
                  loading={isSubmitting}
                  disabled={isSubmitting}
                  buttonColor={ACCENT_COLOR}
                  textColor="#FFFFFF"
                  style={styles.submitButton}
                  contentStyle={styles.submitButtonContent}
                  labelStyle={styles.submitButtonLabel}
                >
                  Xác nhận đăng nhập
                </Button>

                <Pressable
                  disabled={cooldown > 0 || resending}
                  onPress={() => void handleResend()}
                  style={styles.resendBtn}
                >
                  <Text style={styles.resendText}>
                    {cooldown > 0
                      ? `Gửi lại mã sau ${cooldown}s`
                      : resending
                        ? 'Đang gửi lại...'
                        : 'Chưa nhận được mã? Gửi lại OTP'}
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
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 24,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
  },
  targetHighlight: {
    color: ACCENT_LINK_LIGHT,
    fontWeight: '700',
  },
  formBlock: {
    marginTop: 28,
  },
  otpInput: {
    backgroundColor: 'rgba(157,159,168,0.62)',
    borderRadius: 6,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    height: 52,
    overflow: 'hidden',
  },
  otpInputError: {
    borderColor: '#F87171',
  },
  otpInputContent: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 4,
    paddingHorizontal: 14,
  },
  errorText: {
    color: '#FECACA',
    fontSize: 13,
  },
  submitButton: {
    marginTop: 18,
    borderRadius: 6,
  },
  submitButtonContent: {
    height: 48,
  },
  submitButtonLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  resendBtn: {
    marginTop: 18,
    alignItems: 'center',
    paddingVertical: 10,
  },
  resendText: {
    color: ACCENT_LINK_LIGHT,
    fontSize: 14,
    fontWeight: '600',
  },
});
