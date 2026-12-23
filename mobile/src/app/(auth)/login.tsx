import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Keyboard,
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

import { AuthBackgroundVideo } from '../../features/auth/components/AuthBackgroundVideo';
import {
  AppleLogoIcon,
  GoogleLogoIcon,
} from '../../features/auth/components/SocialBrandIcons';
import {
  loginOtpTargetSchema,
  normalizeVnPhoneE164,
  type LoginOtpTargetFormValues,
} from '../../features/auth/schema';
import { supabase, supabaseConfigured } from '../../lib/supabase';

const SHOW_APPLE_ON_ANDROID = true;
const ACCENT_COLOR = '#0F766E';
const ACCENT_LINK_LIGHT = '#2DD4BF';

export default function LoginScreen() {
  const router = useRouter();
  const showAppleButton = Platform.OS === 'ios' || SHOW_APPLE_ON_ANDROID;
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginOtpTargetFormValues>({
    resolver: zodResolver(loginOtpTargetSchema),
    defaultValues: {
      mode: 'phone',
      target: '',
      acceptedTerms: false,
    },
    mode: 'onTouched',
  });

  const mode = watch('mode');
  const acceptedTerms = watch('acceptedTerms');
  const isSubmitDisabled = !acceptedTerms || isSubmitting;

  const switchMode = (nextMode: 'phone' | 'email') => {
    setValue('mode', nextMode);
    setValue('target', '', { shouldValidate: false });
  };

  const onSubmit = async (values: LoginOtpTargetFormValues) => {
    if (!supabaseConfigured) {
      Toast.show({
        type: 'error',
        text1: 'Chưa cấu hình Supabase Auth',
        text2: 'Hãy điền EXPO_PUBLIC_SUPABASE_URL và EXPO_PUBLIC_SUPABASE_ANON_KEY vào mobile/.env',
      });
      return;
    }

    if (values.mode === 'phone') {
      const phone = normalizeVnPhoneE164(values.target);
      const { error } = await supabase.auth.signInWithOtp({
        phone,
        options: { shouldCreateUser: true },
      });
      if (error) {
        Toast.show({
          type: 'error',
          text1: 'Không gửi được mã OTP qua SMS',
          text2: `${error.message} (Nếu chưa bật SMS trên Supabase, bạn có thể chuyển sang tab Email OTP)`,
        });
        return;
      }
      Toast.show({
        type: 'success',
        text1: 'Đã gửi mã OTP',
        text2: `Kiểm tra tin nhắn SMS gửi tới ${phone}`,
      });
      router.push({
        pathname: '/(auth)/verify-otp' as never,
        params: { mode: 'phone', target: phone },
      });
      return;
    }

    const email = values.target.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    if (error) {
      Toast.show({
        type: 'error',
        text1: 'Không gửi được mã OTP qua Email',
        text2: error.message,
      });
      return;
    }
    Toast.show({
      type: 'success',
      text1: 'Đã gửi mã OTP',
      text2: `Kiểm tra hộp thư ${email}`,
    });
    router.push({
      pathname: '/(auth)/verify-otp' as never,
      params: { mode: 'email', target: email },
    });
  };

  const handleOAuthPlaceholder = (provider: 'Google' | 'Apple') => {
    Toast.show({
      type: 'info',
      text1: `Đăng nhập bằng ${provider}`,
      text2: 'Vui lòng dùng đăng nhập OTP Số điện thoại hoặc Email.',
    });
  };

  const handleOpenLegal = (title: string) => {
    Toast.show({
      type: 'info',
      text1: title,
      text2: 'Nội dung pháp lý của AgriDrone.',
    });
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <AuthBackgroundVideo />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.keyboardView}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 12}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              isKeyboardVisible ? styles.scrollContentKeyboard : null,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={styles.topSection}>
              <Pressable
                onPress={() => router.replace('/(tabs)')}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Đóng màn hình đăng nhập"
              >
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </Pressable>

              <Text variant="headlineMedium" style={styles.title}>
                Đăng nhập hoặc đăng ký
              </Text>
              <Text variant="bodyLarge" style={styles.subtitle}>
                Nhận mã xác thực OTP một lần (không cần mật khẩu)
              </Text>

              {/* Mode toggle: Phone OTP vs Email OTP */}
              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => switchMode('phone')}
                  style={[styles.modeTab, mode === 'phone' && styles.modeTabActive]}
                >
                  <Text style={[styles.modeTabText, mode === 'phone' && styles.modeTabTextActive]}>
                    Số điện thoại
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => switchMode('email')}
                  style={[styles.modeTab, mode === 'email' && styles.modeTabActive]}
                >
                  <Text style={[styles.modeTabText, mode === 'email' && styles.modeTabTextActive]}>
                    Email OTP
                  </Text>
                </Pressable>
              </View>

              <View style={styles.formBlock}>
                <Controller
                  control={control}
                  name="target"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      placeholder={mode === 'phone' ? 'Số điện thoại (VD: 0901234567)' : 'Địa chỉ Email'}
                      placeholderTextColor="rgba(255, 255, 255, 0.68)"
                      textColor="#FFFFFF"
                      cursorColor="#FFFFFF"
                      selectionColor={ACCENT_LINK_LIGHT}
                      mode="flat"
                      underlineColor="transparent"
                      activeUnderlineColor="transparent"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType={mode === 'phone' ? 'phone-pad' : 'email-address'}
                      returnKeyType="done"
                      onSubmitEditing={() => {
                        void handleSubmit(onSubmit)();
                      }}
                      style={[
                        styles.emailInput,
                        errors.target ? styles.emailInputError : null,
                      ]}
                      contentStyle={styles.emailInputContent}
                      theme={{
                        colors: {
                          primary: ACCENT_LINK_LIGHT,
                          onSurfaceVariant: 'rgba(255, 255, 255, 0.68)',
                        },
                      }}
                    />
                  )}
                />

                {errors.target?.message ? (
                  <HelperText type="error" visible style={styles.errorText}>
                    {errors.target.message}
                  </HelperText>
                ) : null}

                <Button
                  mode="contained"
                  onPress={() => {
                    void handleSubmit(onSubmit)();
                  }}
                  loading={isSubmitting}
                  disabled={isSubmitDisabled}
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
                    isSubmitDisabled ? styles.submitButtonDisabled : null,
                  ]}
                  contentStyle={styles.submitButtonContent}
                  labelStyle={styles.submitButtonLabel}
                >
                  Gửi mã OTP
                </Button>
              </View>
            </View>

            <View
              style={[
                styles.bottomSection,
                isKeyboardVisible ? styles.bottomSectionKeyboard : null,
              ]}
            >
              {!isKeyboardVisible ? (
                <>
                  <Text style={styles.socialHeading}>Hoặc đăng nhập bằng</Text>

                  <View style={styles.socialRow}>
                    <Pressable
                      onPress={() => handleOAuthPlaceholder('Google')}
                      accessibilityRole="button"
                      accessibilityLabel="Đăng nhập bằng Google"
                      style={({ pressed }) => [
                        styles.socialCircle,
                        pressed ? styles.pressedOpacity : null,
                      ]}
                    >
                      <GoogleLogoIcon size={22} />
                    </Pressable>

                    {showAppleButton ? (
                      <Pressable
                        onPress={() => handleOAuthPlaceholder('Apple')}
                        accessibilityRole="button"
                        accessibilityLabel="Đăng nhập bằng Apple"
                        style={({ pressed }) => [
                          styles.socialCircle,
                          pressed ? styles.pressedOpacity : null,
                        ]}
                      >
                        <AppleLogoIcon size={22} />
                      </Pressable>
                    ) : null}
                  </View>
                </>
              ) : null}

              <Controller
                control={control}
                name="acceptedTerms"
                render={({ field: { value, onChange } }) => (
                  <View style={styles.consentRow}>
                    <Pressable
                      onPress={() => onChange(!value)}
                      hitSlop={10}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: value }}
                      style={styles.checkboxHitTarget}
                    >
                      <View
                        style={[
                          styles.checkboxBox,
                          value ? styles.checkboxBoxChecked : null,
                        ]}
                      >
                        {value ? (
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                        ) : null}
                      </View>
                    </Pressable>

                    <Text style={styles.consentText}>
                      Tôi đồng ý với những nội dung sau của AgriDrone:{' '}
                      <Text
                        style={styles.consentLink}
                        onPress={() => handleOpenLegal('Điều khoản sử dụng')}
                      >
                        Điều khoản sử dụng
                      </Text>{' '}
                      và{' '}
                      <Text
                        style={styles.consentLink}
                        onPress={() => handleOpenLegal('Chính sách quyền riêng tư')}
                      >
                        Chính sách quyền riêng tư
                      </Text>
                    </Text>
                  </View>
                )}
              />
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
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 16,
  },
  scrollContentKeyboard: {
    paddingTop: 20,
  },
  topSection: {
    width: '100%',
  },
  closeBtn: {
    alignSelf: 'flex-end',
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
  },
  modeSwitch: {
    flexDirection: 'row',
    marginTop: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: ACCENT_COLOR,
  },
  modeTabText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: '#FFFFFF',
  },
  formBlock: {
    marginTop: 18,
  },
  emailInput: {
    backgroundColor: 'rgba(157,159,168,0.62)',
    borderRadius: 6,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    height: 48,
    overflow: 'hidden',
  },
  emailInputError: {
    borderColor: '#F87171',
  },
  emailInputContent: {
    fontSize: 16,
    fontWeight: '500',
    paddingHorizontal: 14,
  },
  errorText: {
    color: '#FECACA',
    fontSize: 13,
    paddingHorizontal: 2,
    marginTop: 2,
  },
  submitButton: {
    marginTop: 18,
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
  bottomSection: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 32,
  },
  bottomSectionKeyboard: {
    paddingTop: 12,
  },
  socialHeading: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 16,
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    marginBottom: 28,
  },
  socialCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
    gap: 8,
    paddingHorizontal: 2,
  },
  checkboxHitTarget: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -4,
    marginLeft: -6,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    borderColor: ACCENT_COLOR,
    backgroundColor: ACCENT_COLOR,
  },
  consentText: {
    flex: 1,
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 13,
    lineHeight: 19,
  },
  consentLink: {
    color: ACCENT_LINK_LIGHT,
    fontWeight: '600',
  },
  pressedOpacity: {
    opacity: 0.75,
  },
});
