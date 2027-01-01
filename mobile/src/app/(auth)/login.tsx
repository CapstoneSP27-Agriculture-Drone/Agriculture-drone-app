import axios from 'axios';
import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Image,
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

import { extractApiErrorMessage } from '../../api/partner';
import {
  ocrRegistrationCccd,
  registerWithKycApi,
  verifyRegistrationFace,
  type RegistrationRole,
} from '../../api/registration';
import { AuthBackgroundVideo } from '../../features/auth/components/AuthBackgroundVideo';
import {
  AppleLogoIcon,
  GoogleLogoIcon,
} from '../../features/auth/components/SocialBrandIcons';
import {
  isVnPhone,
  loginEmailSchema,
  mapSupabaseAuthError,
  normalizeVnPhoneE164,
  type LoginEmailFormValues,
} from '../../features/auth/schema';
import { pickBase64Image, type PickSource } from '../../features/partner/imagePickerUpload';
import { supabase, supabaseConfigured } from '../../lib/supabase';
import { confirm, toast } from '../../ui/feedback';

const SHOW_APPLE_ON_ANDROID = true;
const ACCENT_COLOR = '#0F766E';
const ACCENT_LINK_LIGHT = '#2DD4BF';
type AuthMode = 'login' | 'register';

interface PickedPhoto {
  uri: string;
  base64: string;
}

/** Result of comparing the selfie with the CCCD photo. */
type FaceState =
  | { status: 'idle' | 'checking' }
  | { status: 'passed' | 'retry' | 'manual' | 'error'; message: string };

const FACE_IDLE: FaceState = { status: 'idle' };

interface ApiErrorBody {
  code?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
}

function apiErrorBody(err: unknown): ApiErrorBody | undefined {
  return axios.isAxiosError(err) ? (err.response?.data as ApiErrorBody | undefined) : undefined;
}

/** Phiên bản 0.2 (31/12/2026) · M_Đăng kí khách hàng v0.8, M_Đăng kí phi công v0.10. */
export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; role?: string }>();
  const showAppleButton = Platform.OS === 'ios' || SHOW_APPLE_ON_ANDROID;
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [signupRole, setSignupRole] = useState<RegistrationRole>('FARMER');

  // A customer who wants to become a pilot arrives here with the sign-up tab and role preselected
  useEffect(() => {
    if (params.mode === 'register') {
      setAuthMode('register');
      if (params.role === 'PARTNER') setSignupRole('PARTNER');
    }
  }, [params.mode, params.role]);

  // Inline KYC state for the Register tab (no OTP needed at registration)
  const [fullName, setFullName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [frontPhoto, setFrontPhoto] = useState<PickedPhoto | null>(null);
  const [backPhoto, setBackPhoto] = useState<PickedPhoto | null>(null);
  const [selfiePhoto, setSelfiePhoto] = useState<PickedPhoto | null>(null);
  const [frontRead, setFrontRead] = useState(false);
  const [face, setFace] = useState<FaceState>(FACE_IDLE);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [duplicateIdError, setDuplicateIdError] = useState<string | null>(null);
  const [registerFieldErrors, setRegisterFieldErrors] = useState<{
    fullName?: string;
    idNumber?: string;
    phone?: string;
    front?: string;
    back?: string;
    selfie?: string;
  }>({});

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
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginEmailFormValues>({
    resolver: zodResolver(loginEmailSchema),
    defaultValues: {
      email: '',
      acceptedTerms: false,
    },
    mode: 'onTouched',
  });

  const acceptedTerms = watch('acceptedTerms');
  const isLoginSubmitDisabled = !acceptedTerms || isSubmitting;
  const isRegisterBusy = registerBusy || ocrBusy || face.status === 'checking';
  const isRegisterSubmitDisabled = !acceptedTerms || isRegisterBusy;
  const isFaceDone = face.status === 'passed' || face.status === 'manual';
  const canTakeSelfie = frontRead && !duplicateIdError;

  const resetRegisterKycFields = () => {
    setFullName('');
    setIdNumber('');
    setPhone('');
    setFrontPhoto(null);
    setFrontRead(false);
    setBackPhoto(null);
    setSelfiePhoto(null);
    setFace(FACE_IDLE);
    setDuplicateIdError(null);
    setRegisterFieldErrors({});
  };

  const clearSelfie = () => {
    setSelfiePhoto(null);
    setFace(FACE_IDLE);
    setRegisterFieldErrors((prev) => ({ ...prev, selfie: undefined }));
  };

  const showDuplicateId = (data: ApiErrorBody) => {
    const msg =
      data.fieldErrors?.idNumber ||
      data.message ||
      'CCCD này đã có tài khoản cùng vai trò. Hãy đăng nhập tài khoản đó.';
    setDuplicateIdError(msg);
    setRegisterFieldErrors((prev) => ({ ...prev, idNumber: msg }));
    toast.error('CCCD đã được đăng ký', msg);
  };

  const readFrontPhoto = async (photo: PickedPhoto, role: RegistrationRole) => {
    // A new CCCD photo or role makes the previous face result useless
    clearSelfie();
    setFrontRead(false);
    setDuplicateIdError(null);
    setRegisterFieldErrors((prev) => ({ ...prev, front: undefined, idNumber: undefined }));
    setOcrBusy(true);
    try {
      const ocr = await ocrRegistrationCccd({
        base64: photo.base64,
        role,
        docType: 'CCCD_FRONT',
      });
      if (!ocr.is_valid_format) {
        setRegisterFieldErrors((prev) => ({
          ...prev,
          front: ocr.validation_error || 'Ảnh mờ, lóa hoặc sai loại giấy tờ. Vui lòng chụp lại.',
        }));
        return;
      }
      if (ocr.full_name) {
        setFullName(ocr.full_name);
        setRegisterFieldErrors((prev) => ({ ...prev, fullName: undefined }));
      }
      const digits = ocr.document_number?.replace(/\D/g, '') ?? '';
      if (/^[0-9]{9,12}$/.test(digits)) {
        setIdNumber(digits);
      }
      setFrontRead(true);
      toast.success(
        `Đã đọc CCCD (${Math.round(ocr.ocr_confidence)}%)`,
        'Kiểm tra lại Họ tên và Số CCCD.',
      );
    } catch (err) {
      const data = apiErrorBody(err);
      if (data?.code === 'DUPLICATE_ID_NUMBER') {
        showDuplicateId(data);
      } else if (data?.code === 'KYC_AI_NOT_CONFIGURED') {
        setFrontRead(true); // no automatic reading on this server: type the fields, an admin reviews
      } else {
        setRegisterFieldErrors((prev) => ({
          ...prev,
          front: `Chưa đọc được CCCD: ${extractApiErrorMessage(err)} Vui lòng chụp lại.`,
        }));
      }
    } finally {
      setOcrBusy(false);
    }
  };

  const verifyFace = async (selfie: PickedPhoto) => {
    const trimmedName = fullName.trim();
    const identityErrors = {
      fullName:
        trimmedName.length < 2 ? 'Vui lòng nhập họ và tên đầy đủ theo CCCD.' : undefined,
      idNumber: /^[0-9]{9,12}$/.test(idNumber)
        ? undefined
        : 'Số CCCD/CMND phải gồm 9 đến 12 chữ số.',
    };
    setRegisterFieldErrors((prev) => ({ ...prev, ...identityErrors, selfie: undefined }));
    if (identityErrors.fullName || identityErrors.idNumber) {
      setFace({
        status: 'error',
        message: 'Bổ sung Họ tên và Số CCCD ở mục 1 rồi bấm Đối chiếu lại.',
      });
      return;
    }

    setFace({ status: 'checking' });
    try {
      const result = await verifyRegistrationFace({
        role: signupRole,
        fullName: trimmedName,
        idNumber,
        idFrontBase64: frontPhoto!.base64,
        selfieBase64: selfie.base64,
      });
      if (result.status === 'PASSED') {
        setFace({ status: 'passed', message: result.message });
      } else if (result.status === 'MANUAL_REVIEW') {
        setFace({ status: 'manual', message: result.message });
      } else {
        setFace({
          status: 'retry',
          message: `${result.message} Còn ${result.remainingAttempts} lần thử, vui lòng chụp lại.`,
        });
      }
    } catch (err) {
      const data = apiErrorBody(err);
      if (data?.code === 'DUPLICATE_ID_NUMBER') {
        clearSelfie();
        showDuplicateId(data);
        return;
      }
      if (data?.code === 'NEW_SELFIE_REQUIRED') {
        setFace({ status: 'retry', message: data.message ?? 'Vui lòng chụp ảnh chân dung mới.' });
        return;
      }
      if (data?.code === 'KYC_FIELD_MISMATCH' || data?.code === 'KYC_DOCUMENT_UNREADABLE') {
        setRegisterFieldErrors((prev) => ({
          ...prev,
          fullName: data.fieldErrors?.fullName,
          idNumber: data.fieldErrors?.idNumber,
          front: data.fieldErrors?.idFrontBase64,
        }));
        setFace({
          status: 'error',
          message:
            data.message ||
            'Thông tin hoặc ảnh CCCD mặt trước chưa khớp. Vui lòng kiểm tra lại rồi bấm Đối chiếu lại.',
        });
        return;
      }
      setFace({
        status: 'error',
        message: extractApiErrorMessage(
          err,
          'Chưa thể đối chiếu khuôn mặt lúc này. Vui lòng thử lại.',
        ),
      });
    }
  };

  const handlePickPhoto = async (
    slot: 'front' | 'back' | 'selfie',
    source: PickSource,
  ) => {
    try {
      const picked = await pickBase64Image(source, { frontCamera: slot === 'selfie' });
      if (!picked) return;

      if (slot === 'front') {
        setFrontPhoto(picked);
        await readFrontPhoto(picked, signupRole);
      } else if (slot === 'back') {
        setBackPhoto(picked);
        setRegisterFieldErrors((prev) => ({ ...prev, back: undefined }));
      } else {
        setSelfiePhoto(picked);
        await verifyFace(picked);
      }
    } catch (err) {
      toast.error('Không thể chọn ảnh', extractApiErrorMessage(err));
    }
  };

  const handleSelectRole = (role: RegistrationRole) => {
    if (role === signupRole) return;
    setSignupRole(role);
    setDuplicateIdError(null);
    setRegisterFieldErrors((prev) => ({ ...prev, idNumber: undefined, phone: undefined }));
    // CCCD duplicates and face results are kept per role
    if (frontPhoto) void readFrontPhoto(frontPhoto, role);
  };

  // Tab Đăng nhập: chỉ cần nhập email -> gửi OTP
  const onSubmitLogin = async (values: LoginEmailFormValues) => {
    if (!supabaseConfigured) {
      toast.error('Chưa cấu hình Supabase', 'Kiểm tra biến môi trường trong mobile/.env.');
      return;
    }

    const normalizedEmail = values.email.trim().toLowerCase();
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: false,
        },
      });

      if (error) {
        const rawMsg = error.message?.toLowerCase() ?? '';
        if (rawMsg.includes('signups not allowed') || rawMsg.includes('user not found')) {
          toast.error(
            'Email chưa có tài khoản',
            'Vui lòng chuyển sang mục "Đăng ký" để tạo tài khoản và xác thực CCCD trước.',
          );
          return;
        }
        toast.error('Không thể gửi mã xác nhận', mapSupabaseAuthError(error));
        return;
      }

      toast.success('Đã gửi mã OTP đăng nhập', `Kiểm tra mã OTP 6 số tại ${normalizedEmail}.`);
      router.push({
        pathname: '/(auth)/verify-otp' as never,
        params: { email: normalizedEmail, mode: 'login' },
      } as never);
    } catch {
      toast.error('Lỗi kết nối', 'Không thể kết nối máy chủ. Thử lại sau.');
    }
  };

  // Tab Đăng ký: Email + Vai trò + CCCD + Selfie cùng lúc (KHÔNG cần OTP)
  const onSubmitRegister = async (values: LoginEmailFormValues) => {
    const normalizedEmail = values.email.trim().toLowerCase();
    const trimmedName = fullName.trim();

    const nextErrors: typeof registerFieldErrors = {};
    if (trimmedName.length < 2) {
      nextErrors.fullName = 'Vui lòng nhập họ và tên đầy đủ theo CCCD.';
    }
    if (!/^[0-9]{9,12}$/.test(idNumber)) {
      nextErrors.idNumber = 'Số CCCD/CMND phải gồm 9 đến 12 chữ số.';
    }
    if (!isVnPhone(phone)) {
      nextErrors.phone = phone.trim()
        ? 'Số điện thoại không hợp lệ (ví dụ 0901234567).'
        : 'Vui lòng nhập số điện thoại.';
    }
    if (!frontPhoto || !frontRead) {
      nextErrors.front = registerFieldErrors.front || 'Vui lòng chụp hoặc chọn ảnh mặt trước CCCD.';
    }
    if (!backPhoto) {
      nextErrors.back = 'Vui lòng chụp hoặc chọn ảnh mặt sau CCCD.';
    }
    if (!selfiePhoto) {
      nextErrors.selfie = 'Vui lòng chụp ảnh chân dung để đối chiếu khuôn mặt.';
    } else if (!isFaceDone) {
      nextErrors.selfie =
        'message' in face ? face.message : 'Vui lòng chụp lại ảnh chân dung để đối chiếu.';
    }
    setRegisterFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error('Thiếu thông tin đăng ký', 'Vui lòng hoàn thiện đầy đủ ảnh CCCD, ảnh chân dung và thông tin.');
      return;
    }

    // OTP goes to this address at first login, so a typo here locks the person out
    const emailConfirmed = await confirm({
      variant: 'info',
      icon: 'mail-outline',
      title: 'Kiểm tra lại email',
      message: `Mã OTP đăng nhập sẽ được gửi về ${normalizedEmail}. Email này đã đúng chưa?`,
      confirmText: 'Đúng, đăng ký',
      cancelText: 'Sửa email',
    });
    if (!emailConfirmed) return;

    setRegisterBusy(true);
    setDuplicateIdError(null);
    try {
      const resp = await registerWithKycApi({
        email: normalizedEmail,
        role: signupRole,
        phone: normalizeVnPhoneE164(phone),
        fullName: trimmedName,
        idNumber,
        idFrontBase64: frontPhoto!.base64,
        idBackBase64: backPhoto!.base64,
        selfieBase64: selfiePhoto!.base64,
      });

      toast.success('Đăng ký thành công', resp.message);
      resetRegisterKycFields();
      setValue('email', normalizedEmail);
      setAuthMode('login');
    } catch (err) {
      const data = apiErrorBody(err);
      if (data?.code === 'DUPLICATE_ID_NUMBER') {
        showDuplicateId(data);
        return;
      }
      if (data?.code === 'EMAIL_ALREADY_EXISTS') {
        toast.error(
          'Email đã có tài khoản',
          data.message || 'Vui lòng chuyển sang mục Đăng nhập để lấy mã OTP.',
        );
        return;
      }
      if (data?.code === 'DUPLICATE_PHONE') {
        const msg = data.fieldErrors?.phone || data.message;
        setRegisterFieldErrors((prev) => ({ ...prev, phone: msg }));
        toast.error('Số điện thoại đã được dùng', msg);
        return;
      }
      if (data?.code === 'FACE_CHECK_REQUIRED') {
        const msg = data.message || 'Vui lòng chụp lại ảnh chân dung.';
        clearSelfie();
        setRegisterFieldErrors((prev) => ({ ...prev, selfie: msg }));
        toast.warning('Cần đối chiếu lại khuôn mặt', msg);
        return;
      }
      if (data?.code === 'KYC_FIELD_MISMATCH') {
        setRegisterFieldErrors((prev) => ({ ...prev, fullName: data.fieldErrors?.fullName }));
        toast.error('Thông tin chưa khớp CCCD', data.message || 'Vui lòng kiểm tra lại Họ tên.');
        return;
      }
      toast.error('Đăng ký thất bại', extractApiErrorMessage(err));
    } finally {
      setRegisterBusy(false);
    }
  };

  const handleOAuthPlaceholder = (provider: 'Google' | 'Apple') => {
    toast.info(`Đăng nhập bằng ${provider}`, 'Tính năng sẽ sớm ra mắt.');
  };

  const handleOpenLegal = (title: string) => {
    toast.info(title, 'Nội dung pháp lý sẽ sớm được cập nhật.');
  };

  const consent = (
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
            accessibilityLabel="Đồng ý điều khoản sử dụng và chính sách quyền riêng tư của AgriDrone"
            style={styles.checkboxHitTarget}
          >
            <View
              style={[
                styles.checkboxBox,
                value ? styles.checkboxBoxChecked : null,
              ]}
            >
              {value ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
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
  );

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
              authMode === 'register' ? styles.scrollContentRegister : null,
              isKeyboardVisible ? styles.scrollContentKeyboard : null,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={styles.topSection}>
              <View style={styles.modeTabBar}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: authMode === 'login' }}
                  onPress={() => setAuthMode('login')}
                  style={[
                    styles.modeTabBtn,
                    authMode === 'login' && styles.modeTabBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeTabText,
                      authMode === 'login' && styles.modeTabTextActive,
                    ]}
                  >
                    Đăng nhập
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: authMode === 'register' }}
                  onPress={() => setAuthMode('register')}
                  style={[
                    styles.modeTabBtn,
                    authMode === 'register' && styles.modeTabBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeTabText,
                      authMode === 'register' && styles.modeTabTextActive,
                    ]}
                  >
                    Đăng ký
                  </Text>
                </Pressable>
              </View>

              <Text variant="headlineMedium" style={styles.title}>
                {authMode === 'login' ? 'Đăng nhập bằng OTP' : 'Đăng ký & Xác thực CCCD'}
              </Text>
              <Text variant="bodyLarge" style={styles.subtitle}>
                {authMode === 'login'
                  ? 'Nhập email đã đăng ký để nhận mã OTP 6 số'
                  : 'Chọn vai trò, nhập email và chụp CCCD để hoàn tất đăng ký ngay'}
              </Text>

              {authMode === 'register' ? (
                <View style={styles.roleBlock}>
                  <View style={styles.roleSegmentWrap}>
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected: signupRole === 'FARMER' }}
                      disabled={isRegisterBusy}
                      onPress={() => handleSelectRole('FARMER')}
                      style={[
                        styles.roleCard,
                        signupRole === 'FARMER' && styles.roleCardActive,
                      ]}
                    >
                      <Ionicons
                        name="leaf-outline"
                        size={20}
                        color={signupRole === 'FARMER' ? '#FFFFFF' : 'rgba(255,255,255,0.78)'}
                      />
                      <Text
                        style={[
                          styles.roleCardTitle,
                          signupRole === 'FARMER' && styles.roleCardTitleActive,
                        ]}
                      >
                        Khách hàng
                      </Text>
                      <Text style={styles.roleCardSub}>Đặt dịch vụ phun drone</Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected: signupRole === 'PARTNER' }}
                      disabled={isRegisterBusy}
                      onPress={() => handleSelectRole('PARTNER')}
                      style={[
                        styles.roleCard,
                        signupRole === 'PARTNER' && styles.roleCardActive,
                      ]}
                    >
                      <Ionicons
                        name="airplane-outline"
                        size={20}
                        color={signupRole === 'PARTNER' ? '#FFFFFF' : 'rgba(255,255,255,0.78)'}
                      />
                      <Text
                        style={[
                          styles.roleCardTitle,
                          signupRole === 'PARTNER' && styles.roleCardTitleActive,
                        ]}
                      >
                        Phi công
                      </Text>
                      <Text style={styles.roleCardSub}>Nhận đơn & vận hành bay</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.roleHint}>
                    Vai trò cố định theo tài khoản. Cùng 1 số CCCD có thể đăng ký thêm vai trò còn lại bằng email khác.
                  </Text>
                </View>
              ) : null}

              <View style={styles.formBlock}>
                <Controller
                  control={control}
                  name="email"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      placeholder="Email"
                      placeholderTextColor="rgba(255, 255, 255, 0.68)"
                      textColor="#FFFFFF"
                      cursorColor="#FFFFFF"
                      selectionColor={ACCENT_LINK_LIGHT}
                      mode="flat"
                      underlineColor="transparent"
                      activeUnderlineColor="transparent"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      returnKeyType={authMode === 'login' ? 'done' : 'next'}
                      onSubmitEditing={() => {
                        if (authMode === 'login') {
                          void handleSubmit(onSubmitLogin)();
                        }
                      }}
                      accessibilityLabel="Địa chỉ email"
                      style={[
                        styles.emailInput,
                        errors.email ? styles.emailInputError : null,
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

                {errors.email?.message ? (
                  <HelperText type="error" visible style={styles.errorText}>
                    {errors.email.message}
                  </HelperText>
                ) : null}

                {authMode === 'register' ? (
                  <View style={styles.kycInlineSection}>
                    {/* Ảnh được gửi đi đối chiếu ngay khi chụp nên phải đồng ý trước */}
                    {consent}

                    {/* Khối 1: Thông tin cá nhân theo CCCD */}
                    <View style={styles.registerGroupCard}>
                      <Text style={styles.kycSectionHeading}>
                        1. Thông tin theo CCCD
                      </Text>
                      <Text style={styles.kycSectionSub}>
                        Họ tên và số CCCD tự điền khi bạn chụp mặt trước CCCD bên dưới.
                      </Text>

                      <TextInput
                        value={fullName}
                        onChangeText={(t) => {
                          setFullName(t);
                          setRegisterFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                        }}
                        placeholder="Họ và tên (theo CCCD)"
                        accessibilityLabel="Họ và tên theo CCCD"
                        editable={!isRegisterBusy}
                        placeholderTextColor="rgba(255, 255, 255, 0.68)"
                        textColor="#FFFFFF"
                        cursorColor="#FFFFFF"
                        selectionColor={ACCENT_LINK_LIGHT}
                        mode="flat"
                        underlineColor="transparent"
                        activeUnderlineColor="transparent"
                        style={[
                          styles.emailInput,
                          registerFieldErrors.fullName ? styles.emailInputError : null,
                        ]}
                        contentStyle={styles.emailInputContent}
                        theme={{
                          colors: {
                            primary: ACCENT_LINK_LIGHT,
                            onSurfaceVariant: 'rgba(255, 255, 255, 0.68)',
                          },
                        }}
                      />
                      {registerFieldErrors.fullName ? (
                        <HelperText type="error" visible style={styles.errorText}>
                          {registerFieldErrors.fullName}
                        </HelperText>
                      ) : null}

                      <TextInput
                        value={idNumber}
                        onChangeText={(t) => {
                          setIdNumber(t.replace(/\D/g, '').slice(0, 12));
                          if (isFaceDone) clearSelfie();
                          setDuplicateIdError(null);
                          setRegisterFieldErrors((prev) => ({ ...prev, idNumber: undefined }));
                        }}
                        placeholder="Số CCCD / CMND (9–12 chữ số)"
                        accessibilityLabel="Số CCCD hoặc CMND"
                        editable={!isRegisterBusy}
                        placeholderTextColor="rgba(255, 255, 255, 0.68)"
                        textColor="#FFFFFF"
                        cursorColor="#FFFFFF"
                        selectionColor={ACCENT_LINK_LIGHT}
                        mode="flat"
                        underlineColor="transparent"
                        activeUnderlineColor="transparent"
                        keyboardType="number-pad"
                        style={[
                          styles.emailInput,
                          registerFieldErrors.idNumber || duplicateIdError
                            ? styles.emailInputError
                            : null,
                        ]}
                        contentStyle={styles.emailInputContent}
                        theme={{
                          colors: {
                            primary: ACCENT_LINK_LIGHT,
                            onSurfaceVariant: 'rgba(255, 255, 255, 0.68)',
                          },
                        }}
                      />
                      {registerFieldErrors.idNumber || duplicateIdError ? (
                        <HelperText type="error" visible style={styles.errorText}>
                          {registerFieldErrors.idNumber || duplicateIdError}
                        </HelperText>
                      ) : null}

                      {duplicateIdError ? (
                        <Pressable
                          onPress={() => setAuthMode('login')}
                          style={styles.switchLoginBtn}
                        >
                          <Ionicons name="log-in-outline" size={16} color={ACCENT_LINK_LIGHT} />
                          <Text style={styles.switchLoginBtnText}>
                            Chuyển sang Đăng nhập tài khoản cũ
                          </Text>
                        </Pressable>
                      ) : null}

                      <TextInput
                        value={phone}
                        onChangeText={(t) => {
                          setPhone(t);
                          setRegisterFieldErrors((prev) => ({ ...prev, phone: undefined }));
                        }}
                        placeholder="Số điện thoại"
                        accessibilityLabel="Số điện thoại"
                        editable={!registerBusy}
                        placeholderTextColor="rgba(255, 255, 255, 0.68)"
                        textColor="#FFFFFF"
                        cursorColor="#FFFFFF"
                        selectionColor={ACCENT_LINK_LIGHT}
                        mode="flat"
                        underlineColor="transparent"
                        activeUnderlineColor="transparent"
                        keyboardType="phone-pad"
                        autoComplete="tel"
                        textContentType="telephoneNumber"
                        maxLength={16}
                        style={[
                          styles.emailInput,
                          registerFieldErrors.phone ? styles.emailInputError : null,
                        ]}
                        contentStyle={styles.emailInputContent}
                        theme={{
                          colors: {
                            primary: ACCENT_LINK_LIGHT,
                            onSurfaceVariant: 'rgba(255, 255, 255, 0.68)',
                          },
                        }}
                      />
                      {registerFieldErrors.phone ? (
                        <HelperText type="error" visible style={styles.errorText}>
                          {registerFieldErrors.phone}
                        </HelperText>
                      ) : null}
                    </View>

                    {/* Khối 2: 3 ảnh xác thực đi liền nhau */}
                    <View style={styles.registerGroupCard}>
                      <Text style={styles.kycSectionHeading}>
                        2. Ảnh giấy tờ & Chân dung
                      </Text>
                      <Text style={styles.kycSectionSub}>
                        {acceptedTerms
                          ? 'Chụp rõ nét 2 mặt CCCD, sau đó chụp chân dung. Hệ thống đối chiếu khuôn mặt ngay.'
                          : 'Vui lòng đồng ý điều khoản ở trên trước khi chụp ảnh.'}
                      </Text>

                      <PhotoCaptureSlot
                        title="Ảnh CCCD mặt trước *"
                        photo={frontPhoto}
                        done={frontRead}
                        busyLabel={ocrBusy ? 'Đang đọc thông tin CCCD…' : undefined}
                        disabled={!acceptedTerms || isRegisterBusy}
                        error={registerFieldErrors.front}
                        onCamera={() => void handlePickPhoto('front', 'camera')}
                        onLibrary={() => void handlePickPhoto('front', 'library')}
                      />

                      <PhotoCaptureSlot
                        title="Ảnh CCCD mặt sau *"
                        photo={backPhoto}
                        done={Boolean(backPhoto)}
                        disabled={!acceptedTerms || isRegisterBusy}
                        error={registerFieldErrors.back}
                        onCamera={() => void handlePickPhoto('back', 'camera')}
                        onLibrary={() => void handlePickPhoto('back', 'library')}
                      />

                      <PhotoCaptureSlot
                        title="Ảnh chân dung chụp trực tiếp *"
                        photo={selfiePhoto}
                        done={face.status === 'passed'}
                        busyLabel={
                          face.status === 'checking' ? 'Đang đối chiếu khuôn mặt…' : undefined
                        }
                        disabled={!acceptedTerms || isRegisterBusy || !canTakeSelfie}
                        error={
                          registerFieldErrors.selfie ??
                          (face.status === 'retry' || face.status === 'error'
                            ? face.message
                            : undefined)
                        }
                        onCamera={() => void handlePickPhoto('selfie', 'camera')}
                        onRetryCheck={
                          face.status === 'error' && selfiePhoto && canTakeSelfie
                            ? () => void verifyFace(selfiePhoto)
                            : undefined
                        }
                      >
                        {!canTakeSelfie ? (
                          <Text style={styles.photoHintText}>
                            Mở sau khi đọc được mặt trước CCCD.
                          </Text>
                        ) : null}
                        {face.status === 'passed' || face.status === 'manual' ? (
                          <View style={styles.photoResultRow} accessibilityLiveRegion="polite">
                            <Ionicons
                              name={face.status === 'passed' ? 'checkmark-circle' : 'time-outline'}
                              size={16}
                              color={face.status === 'passed' ? ACCENT_LINK_LIGHT : '#FCD34D'}
                            />
                            <Text
                              style={[
                                styles.photoResultText,
                                face.status === 'manual' ? styles.photoResultTextManual : null,
                              ]}
                            >
                              {face.message}
                            </Text>
                          </View>
                        ) : null}
                      </PhotoCaptureSlot>
                    </View>
                  </View>
                ) : null}

                <Button
                  mode="contained"
                  onPress={() => {
                    if (authMode === 'login') {
                      void handleSubmit(onSubmitLogin)();
                    } else {
                      void handleSubmit(onSubmitRegister)();
                    }
                  }}
                  loading={authMode === 'login' ? isSubmitting : registerBusy}
                  disabled={
                    authMode === 'login' ? isLoginSubmitDisabled : isRegisterSubmitDisabled
                  }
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
                    (authMode === 'login'
                      ? isLoginSubmitDisabled
                      : isRegisterSubmitDisabled)
                      ? styles.submitButtonDisabled
                      : null,
                  ]}
                  contentStyle={styles.submitButtonContent}
                  labelStyle={styles.submitButtonLabel}
                >
                  {authMode === 'login' ? 'Gửi mã OTP đăng nhập' : 'Đăng ký'}
                </Button>
              </View>
            </View>

            {/* Bottom section: Social OAuth (login tab only when keyboard hidden) + Terms Consent */}
            <View
              style={[
                styles.bottomSection,
                isKeyboardVisible ? styles.bottomSectionKeyboard : null,
              ]}
            >
              {authMode === 'login' && !isKeyboardVisible ? (
                <>
                  <Text style={styles.socialHeading}>Đăng nhập bằng</Text>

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

              {authMode === 'login' ? consent : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function PhotoCaptureSlot({
  title,
  photo,
  done,
  busyLabel,
  disabled,
  error,
  onCamera,
  onLibrary,
  onRetryCheck,
  children,
}: {
  title: string;
  photo: PickedPhoto | null;
  /** The photo was accepted, not just taken. */
  done: boolean;
  busyLabel?: string;
  disabled: boolean;
  error?: string;
  onCamera: () => void;
  /** Left out for the selfie, which must be taken live. */
  onLibrary?: () => void;
  /** Checks the same photo again after a connection or typing problem. */
  onRetryCheck?: () => void;
  children?: ReactNode;
}) {
  const buttonStyle = ({ pressed }: { pressed: boolean }) => [
    styles.photoBtn,
    disabled ? styles.photoBtnDisabled : null,
    pressed ? styles.photoBtnPressed : null,
  ];
  return (
    <View style={[styles.photoCard, error ? styles.photoCardError : null]}>
      <View style={styles.photoCardHeader}>
        <Text style={styles.photoCardTitle}>{title}</Text>
        {done ? (
          <Ionicons name="checkmark-circle" size={18} color={ACCENT_LINK_LIGHT} />
        ) : null}
      </View>

      {photo ? (
        <Image
          source={{ uri: photo.uri }}
          style={styles.photoPreview}
          resizeMode={onLibrary ? 'cover' : 'contain'}
        />
      ) : null}

      {busyLabel ? (
        <View style={styles.photoBusyRow} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={ACCENT_LINK_LIGHT} />
          <Text style={styles.photoBusyText}>{busyLabel}</Text>
        </View>
      ) : null}

      {children}

      {error ? (
        <Text style={styles.photoErrorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <View style={styles.photoActionRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onCamera}
          style={buttonStyle}
        >
          <Ionicons name="camera-outline" size={16} color="#FFFFFF" />
          <Text style={styles.photoBtnText}>{photo ? 'Chụp lại' : 'Chụp ảnh'}</Text>
        </Pressable>
        {onLibrary ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onLibrary}
            style={buttonStyle}
          >
            <Ionicons name="images-outline" size={16} color="#FFFFFF" />
            <Text style={styles.photoBtnText}>Thư viện</Text>
          </Pressable>
        ) : null}
        {onRetryCheck ? (
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={onRetryCheck}
            style={buttonStyle}
          >
            <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
            <Text style={styles.photoBtnText}>Đối chiếu lại</Text>
          </Pressable>
        ) : null}
      </View>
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
    paddingTop: 48,
    paddingBottom: 20,
  },
  scrollContentRegister: {
    paddingTop: 20,
  },
  scrollContentKeyboard: {
    paddingTop: 20,
  },
  topSection: {
    width: '100%',
  },
  modeTabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    marginBottom: 18,
  },
  modeTabBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabBtnActive: {
    backgroundColor: ACCENT_COLOR,
  },
  modeTabText: {
    fontSize: 15,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.78)',
  },
  modeTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
  },
  roleBlock: {
    marginTop: 14,
    gap: 8,
  },
  roleSegmentWrap: {
    flexDirection: 'row',
    gap: 10,
  },
  roleCard: {
    flex: 1,
    minHeight: 80,
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 12,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  roleCardActive: {
    borderColor: ACCENT_LINK_LIGHT,
    backgroundColor: 'rgba(15, 118, 110, 0.88)',
  },
  roleCardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.88)',
  },
  roleCardTitleActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  roleCardSub: {
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.78)',
  },
  roleHint: {
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(255, 255, 255, 0.78)',
    paddingHorizontal: 2,
  },
  formBlock: {
    marginTop: 14,
    gap: 10,
  },
  kycInlineSection: {
    marginTop: 6,
    gap: 14,
  },
  registerGroupCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    padding: 14,
    gap: 10,
  },
  kycSectionHeading: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  kycSectionSub: {
    color: 'rgba(255, 255, 255, 0.76)',
    fontSize: 12,
    lineHeight: 17,
    marginTop: -4,
    marginBottom: 2,
  },
  photoCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    backgroundColor: 'rgba(15, 23, 42, 0.46)',
    padding: 12,
    gap: 8,
  },
  photoCardError: {
    borderColor: '#F87171',
  },
  photoCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  photoCardTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  photoPreview: {
    width: '100%',
    height: 120,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  photoBusyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  photoBusyText: {
    color: ACCENT_LINK_LIGHT,
    fontSize: 12,
    fontWeight: '600',
  },
  photoActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  photoBtnDisabled: {
    opacity: 0.45,
  },
  photoBtnPressed: {
    transform: [{ scale: 0.97 }],
  },
  photoHintText: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 12,
    lineHeight: 17,
  },
  photoResultRow: {
    flexDirection: 'row',
    gap: 6,
  },
  photoResultText: {
    flex: 1,
    color: ACCENT_LINK_LIGHT,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  photoResultTextManual: {
    color: '#FCD34D',
  },
  photoBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  photoErrorText: {
    color: '#FECACA',
    fontSize: 12,
  },
  switchLoginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 118, 110, 0.38)',
    borderWidth: 1,
    borderColor: ACCENT_LINK_LIGHT,
  },
  switchLoginBtnText: {
    color: ACCENT_LINK_LIGHT,
    fontSize: 13,
    fontWeight: '700',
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
    fontSize: 15,
    fontWeight: '500',
    paddingHorizontal: 14,
  },
  errorText: {
    color: '#FECACA',
    fontSize: 13,
    paddingHorizontal: 2,
    marginTop: -4,
  },
  submitButton: {
    marginTop: 10,
    borderRadius: 8,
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
    paddingTop: 24,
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
    marginBottom: 24,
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
