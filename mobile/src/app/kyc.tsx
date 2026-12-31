import axios from 'axios';
import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  extractKycDocumentAi,
  type OcrDocumentResult,
} from '../api/kycAi';
import { extractApiErrorMessage } from '../api/partner';
import { fetchMyUser, submitMyKyc, type KycStatus } from '../api/user';
import { ImagePreviewModal } from '../components/ImagePreviewModal';
import { AgriColors } from '../constants/theme';
import { kycFormSchema, normalizeVnPhoneE164, type KycFormValues } from '../features/auth/schema';
import { pickAndUploadKycDocument, type PickSource } from '../features/partner/imagePickerUpload';
import { formatPhoneForDisplay } from '../features/profile/schema';
import { resolveKycPreviewUri, saveKycPreviewUri } from '../features/partner/kycPreviewCache';
import { supabase } from '../lib/supabase';
import { toast } from '../ui/feedback';
import { UI } from '../ui/tokens';

function kycStatusBannerMeta(status?: KycStatus, remainingAttempts?: number, maxAttempts = 3) {
  switch (status) {
    case 'APPROVED':
      return {
        title: 'Đã xác thực danh tính',
        sub: 'Tài khoản của bạn đã đủ điều kiện pháp lý.',
        bg: '#F0FDFA',
        border: '#2DD4BF',
        color: '#0F766E',
      };
    case 'RETRY_REQUIRED': {
      const rem = remainingAttempts ?? 1;
      return {
        title: `Xác thực khuôn mặt chưa khớp (Còn ${rem}/${maxAttempts} lần thử)`,
        sub: 'Vui lòng chụp lại ảnh chân dung đủ sáng, nhìn thẳng, không đeo kính hoặc khẩu trang. Sau 3 lần không khớp, hồ sơ sẽ tự động chuyển Quản trị viên duyệt thủ công.',
        bg: '#FFFBEB',
        border: '#FCD34D',
        color: '#B45309',
      };
    }
    case 'PENDING':
      return {
        title: 'Đang chờ quản trị viên duyệt thủ công',
        sub: 'Hồ sơ căn cước & ảnh chân dung của bạn đang được quản trị viên kiểm tra và phê duyệt.',
        bg: '#FEF3C7',
        border: '#FDE68A',
        color: '#B45309',
      };
    case 'REJECTED':
      return {
        title: 'Hồ sơ xác thực bị từ chối',
        sub: 'Vui lòng xem lý do bên dưới, chụp lại ảnh rõ nét và gửi lại (bạn có 3 lần xác thực tự động mới).',
        bg: '#FEE2E2',
        border: '#FCA5A5',
        color: '#B91C1C',
      };
    default:
      return {
        title: 'Chưa xác thực danh tính',
        sub: 'Cần cung cấp căn cước công dân 2 mặt và ảnh chân dung để đăng ký đối tác hoặc tạo ruộng.',
        bg: '#F0FDFA',
        border: '#CCFBF1',
        color: '#0F766E',
      };
  }
}

/** Phiên bản 0.2 (31/12/2026) · M_Đăng kí khách hàng v0.8, M_Đăng kí phi công v0.10. */
export default function KycVerificationScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ onboarding?: string | string[] }>();
  const rawOnboarding = Array.isArray(params.onboarding) ? params.onboarding[0] : params.onboarding;
  const isOnboarding = rawOnboarding === '1';

  const handleOnboardingSignOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    router.replace('/(auth)/login');
  };

  const [uploadingSlot, setUploadingSlot] = useState<'front' | 'back' | 'selfie' | null>(null);
  const [aiBusyLabel, setAiBusyLabel] = useState<string | null>(null);
  const [frontOcrResult, setFrontOcrResult] = useState<OcrDocumentResult | null>(null);
  const [duplicateIdError, setDuplicateIdError] = useState<string | null>(null);
  const [previewUris, setPreviewUris] = useState<{
    front: string | null;
    back: string | null;
    selfie: string | null;
  }>({
    front: null,
    back: null,
    selfie: null,
  });
  const [viewerImage, setViewerImage] = useState<{ uri: string; title: string } | null>(null);

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    retry: false,
  });

  const me = meQuery.data;

  const {
    control,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    setValue,
    watch,
    formState: { errors },
  } = useForm<KycFormValues>({
    resolver: zodResolver(kycFormSchema),
    defaultValues: {
      fullName: '',
      idNumber: '',
      phone: '',
      idFrontKey: '',
      idBackKey: '',
      selfieKey: '',
    },
  });

  useEffect(() => {
    if (!me) return;
    const mustRetakeSelfie = me.kycStatus === 'RETRY_REQUIRED';
    reset({
      fullName: me.fullName ?? '',
      idNumber: me.kycIdNumber ?? '',
      phone: formatPhoneForDisplay(me.phone),
      idFrontKey: me.kycFrontKey ?? '',
      idBackKey: me.kycBackKey ?? '',
      selfieKey: mustRetakeSelfie ? '' : (me.kycSelfieKey ?? ''),
    });

    let active = true;
    void Promise.all([
      resolveKycPreviewUri(me.kycFrontKey),
      resolveKycPreviewUri(me.kycBackKey),
      mustRetakeSelfie ? Promise.resolve(null) : resolveKycPreviewUri(me.kycSelfieKey),
    ]).then(([front, back, selfie]) => {
      if (!active) return;
      setPreviewUris((prev) => ({
        front: front ?? prev.front,
        back: back ?? prev.back,
        selfie: mustRetakeSelfie ? null : (selfie ?? prev.selfie),
      }));
    });
    return () => {
      active = false;
    };
  }, [me, reset]);

  const submitMutation = useMutation({
    mutationFn: (values: KycFormValues) =>
      submitMyKyc({
        fullName: values.fullName.trim(),
        idNumber: values.idNumber.trim(),
        phone: normalizeVnPhoneE164(values.phone),
        idFrontKey: values.idFrontKey.trim(),
        idBackKey: values.idBackKey.trim(),
        selfieKey: values.selfieKey.trim(),
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['user-me'], updated);
      await queryClient.invalidateQueries({ queryKey: ['partner-me'] });
      if (updated.kycStatus === 'APPROVED') {
        toast.success('Xác thực danh tính thành công', 'Hồ sơ của bạn đã được tự động duyệt.');
        if (isOnboarding) {
          router.replace('/(tabs)');
        } else {
          router.back();
        }
        return;
      }
      if (updated.kycStatus === 'RETRY_REQUIRED') {
        const remaining = updated.kycRemainingFaceAttempts ?? 1;
        setValue('selfieKey', '', { shouldValidate: false });
        setPreviewUris((prev) => ({ ...prev, selfie: null }));
        toast.warning(
          `Khuôn mặt chưa khớp — còn ${remaining} lần thử`,
          'Vui lòng chụp lại ảnh chân dung mới rõ mặt để thử lại.',
        );
        return;
      }
      toast.info(
        'Đã chuyển duyệt thủ công',
        updated.kycFaceAttempts && updated.kycFaceAttempts >= (updated.kycMaxFaceAttempts ?? 3)
          ? 'Bạn đã hết 3 lần xác thực tự động. Hồ sơ đã được gửi Quản trị viên kiểm tra.'
          : 'Hồ sơ đã được gửi lên Quản trị viên kiểm tra và duyệt sớm.',
      );
      if (isOnboarding) {
        router.replace('/(tabs)');
      } else {
        router.back();
      }
    },
    onError: (err) => {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as {
          code?: string;
          message?: string;
          fieldErrors?: Record<string, string>;
        } | undefined;
        if (data?.fieldErrors && !Array.isArray(data.fieldErrors)) {
          const validFields: Array<keyof KycFormValues> = [
            'fullName',
            'idNumber',
            'phone',
            'idFrontKey',
            'idBackKey',
            'selfieKey',
          ];
          for (const key of validFields) {
            const msg = data.fieldErrors[key];
            if (msg) {
              setError(key, { type: 'server', message: msg });
            }
          }
        }
        if (data?.code === 'DUPLICATE_ID_NUMBER') {
          const dupMsg =
            (data.fieldErrors && !Array.isArray(data.fieldErrors) ? data.fieldErrors.idNumber : undefined) ||
            data.message ||
            'CCCD này đã có tài khoản cùng vai trò. Hãy đăng nhập tài khoản đó.';
          setDuplicateIdError(dupMsg);
          setError('idNumber', { type: 'server', message: dupMsg });
          toast.error('CCCD đã được đăng ký', dupMsg);
          return;
        }
        if (data?.code === 'DUPLICATE_PHONE') {
          toast.error('Số điện thoại đã được dùng', data.message);
          return;
        }
        if (data?.code === 'KYC_FIELD_MISMATCH') {
          toast.error('Thông tin chưa khớp CCCD', data.message || 'Vui lòng kiểm tra lại Họ tên và Số CCCD.');
          return;
        }
        if (data?.code === 'KYC_DOCUMENT_UNREADABLE') {
          toast.error('Ảnh CCCD chưa rõ nét', data.message || 'Vui lòng chụp lại ảnh CCCD mặt trước rõ hơn.');
          return;
        }
        if (data?.code === 'NEW_SELFIE_REQUIRED') {
          setValue('selfieKey', '', { shouldValidate: false });
          setPreviewUris((prev) => ({ ...prev, selfie: null }));
          toast.warning('Cần ảnh chân dung mới', data.message || 'Vui lòng chụp lại ảnh chân dung mới.');
          return;
        }
      }
      toast.error('Gửi hồ sơ xác thực thất bại', extractApiErrorMessage(err));
    },
  });

  const handleUploadSlot = async (
    slot: 'front' | 'back' | 'selfie',
    fieldName: 'idFrontKey' | 'idBackKey' | 'selfieKey',
    source: PickSource,
  ) => {
    try {
      setUploadingSlot(slot);
      const uploaded = await pickAndUploadKycDocument(source, { frontCamera: slot === 'selfie' });
      if (!uploaded) {
        return;
      }
      setValue(fieldName, uploaded.remoteValue, { shouldValidate: true });
      setPreviewUris((prev) => ({ ...prev, [slot]: uploaded.localUri }));
      void saveKycPreviewUri(uploaded.remoteValue, uploaded.localUri);

      // Chụp chân dung xong là đối chiếu luôn, không cần bấm nút gửi
      if (slot === 'selfie') {
        await handleSubmit((vals) => submitMutation.mutate(vals))();
        return;
      }
      toast.success('Tải ảnh thành công');

      // Tự động gọi Gemini OCR cho CCCD mặt trước / mặt sau để điền sẵn Họ tên & Số CCCD
      if (slot === 'front' || slot === 'back') {
        try {
          if (slot === 'front') {
            setDuplicateIdError(null);
            clearErrors('idNumber');
          }
          setAiBusyLabel(
            slot === 'front'
              ? 'Hệ thống đang đọc thông tin CCCD mặt trước...'
              : 'Hệ thống đang kiểm tra CCCD mặt sau...',
          );
          const ocr = await extractKycDocumentAi(
            uploaded.remoteValue,
            slot === 'front' ? 'CCCD_FRONT' : 'CCCD_BACK',
          );
          if (slot === 'front') {
            setFrontOcrResult(ocr);
          }
          if (!ocr.is_valid_format) {
            toast.error(
              'Ảnh CCCD chưa đạt chuẩn',
              ocr.validation_error || 'Ảnh mờ, lóa hoặc sai loại giấy tờ.',
            );
          } else if (slot === 'front') {
            if (ocr.full_name) {
              setValue('fullName', ocr.full_name, { shouldValidate: true });
            }
            if (ocr.document_number) {
              const digitsOnly = ocr.document_number.replace(/\D/g, '');
              if (digitsOnly.length >= 9 && digitsOnly.length <= 12) {
                setValue('idNumber', digitsOnly, { shouldValidate: true });
              }
            }
            toast.success(
              `Hệ thống đã tự điền CCCD (${Math.round(ocr.ocr_confidence)}%)`,
              'Kiểm tra lại thông tin trước khi gửi.',
            );
          }
        } catch (ocrErr) {
          if (axios.isAxiosError(ocrErr)) {
            const data = ocrErr.response?.data as {
              code?: string;
              message?: string;
              fieldErrors?: Record<string, string>;
            } | undefined;
            if (data?.code === 'DUPLICATE_ID_NUMBER') {
              const dupMsg =
                data.fieldErrors?.idNumber ||
                data.message ||
                'CCCD này đã có tài khoản cùng vai trò. Hãy đăng nhập tài khoản đó.';
              setDuplicateIdError(dupMsg);
              setError('idNumber', { type: 'server', message: dupMsg });
              toast.error('CCCD đã được đăng ký', dupMsg);
              return;
            }
          }
          // Cho phép người dùng nhập tay nếu hệ thống OCR đang bận
        } finally {
          setAiBusyLabel(null);
        }
      }
    } catch (err) {
      toast.error('Không thể tải ảnh', extractApiErrorMessage(err));
    } finally {
      setUploadingSlot(null);
    }
  };

  const banner = kycStatusBannerMeta(
    me?.kycStatus,
    me?.kycRemainingFaceAttempts,
    me?.kycMaxFaceAttempts ?? 3,
  );
  const isPendingManualReview = me?.kycStatus === 'PENDING';
  const hasExistingKyc = Boolean(
    me?.kycStatus && me.kycStatus !== 'UNSUBMITTED' && me.kycStatus !== 'RETRY_REQUIRED',
  );
  const frontKey = watch('idFrontKey');
  const backKey = watch('idBackKey');
  const selfieKey = watch('selfieKey');
  // Chân dung được gửi đối chiếu ngay khi chụp, nên các mục khác phải xong trước
  const canTakeSelfie =
    kycFormSchema.omit({ selfieKey: true }).safeParse(watch()).success &&
    !duplicateIdError &&
    !aiBusyLabel &&
    frontOcrResult?.is_valid_format !== false &&
    !isPendingManualReview &&
    !submitMutation.isPending;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          {isOnboarding ? (
            <View style={{ width: 84 }} />
          ) : (
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={22} color={UI.color.text} />
            </Pressable>
          )}
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {isOnboarding ? 'Hoàn tất xác thực CCCD' : 'Xác thực danh tính (CCCD)'}
          </Text>
          {isOnboarding ? (
            <Pressable
              onPress={() => void handleOnboardingSignOut()}
              style={styles.logoutTopBtn}
              accessibilityRole="button"
              accessibilityLabel="Đăng xuất"
            >
              <Ionicons name="log-out-outline" size={16} color={UI.color.danger} />
              <Text style={styles.logoutTopBtnText}>Đăng xuất</Text>
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.container}>
            <View
              style={[
                styles.statusCard,
                { backgroundColor: banner.bg, borderColor: banner.border },
              ]}
            >
              <Text style={[styles.statusTitle, { color: banner.color }]}>{banner.title}</Text>
              <Text style={styles.statusSub}>{banner.sub}</Text>
              {me?.kycStatus === 'REJECTED' && me.kycNote ? (
                <Text style={styles.rejectReason}>Lý do từ chối: {me.kycNote}</Text>
              ) : null}
              {me?.kycStatus === 'RETRY_REQUIRED' && me.kycNote ? (
                <Text style={styles.rejectReason}>{me.kycNote}</Text>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Thông tin căn cước công dân</Text>

              <View style={styles.fieldWrap}>
                <Text style={styles.fieldLabel}>Họ và tên (theo CCCD) *</Text>
                <Controller
                  control={control}
                  name="fullName"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="NGUYỄN VĂN A"
                      placeholderTextColor="#9CA3AF"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
                {errors.fullName?.message ? (
                  <Text style={styles.fieldError}>{errors.fullName.message}</Text>
                ) : null}
              </View>

              <View style={styles.fieldWrap}>
                <Text style={styles.fieldLabel}>
                  Số CCCD / CMND (9–12 số) *{me?.kycStatus === 'APPROVED' ? ' (đã xác thực)' : ''}
                </Text>
                <Controller
                  control={control}
                  name="idNumber"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={[
                        styles.input,
                        me?.kycStatus === 'APPROVED'
                          ? { backgroundColor: '#F3F4F6', color: '#4B5563' }
                          : null,
                      ]}
                      placeholder="092098001234"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="number-pad"
                      maxLength={12}
                      editable={me?.kycStatus !== 'APPROVED'}
                      value={value}
                      onBlur={onBlur}
                      onChangeText={(text) => {
                        if (duplicateIdError) {
                          setDuplicateIdError(null);
                          clearErrors('idNumber');
                        }
                        onChange(text);
                      }}
                    />
                  )}
                />
                {errors.idNumber?.message ? (
                  <Text style={styles.fieldError}>{errors.idNumber.message}</Text>
                ) : null}
                {duplicateIdError ? (
                  <Pressable
                    onPress={async () => {
                      await supabase.auth.signOut();
                      queryClient.clear();
                      router.replace('/(auth)/login' as never);
                    }}
                    style={styles.switchAccountBtn}
                  >
                    <Ionicons name="log-in-outline" size={16} color={AgriColors.primary} />
                    <Text style={styles.switchAccountBtnText}>Đăng nhập tài khoản cũ</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.fieldWrap}>
                <Text style={styles.fieldLabel}>Số điện thoại *</Text>
                <Controller
                  control={control}
                  name="phone"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="0901234567"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="phone-pad"
                      autoComplete="tel"
                      textContentType="telephoneNumber"
                      maxLength={16}
                      value={value}
                      onBlur={onBlur}
                      onChangeText={(text) => {
                        clearErrors('phone');
                        onChange(text);
                      }}
                    />
                  )}
                />
                {errors.phone?.message ? (
                  <Text style={styles.fieldError}>{errors.phone.message}</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Ảnh giấy tờ & Chân dung</Text>

              <KycPhotoSlot
                label="1. Ảnh mặt trước CCCD *"
                uploaded={Boolean(frontKey)}
                previewUri={previewUris.front}
                loading={uploadingSlot === 'front'}
                error={errors.idFrontKey?.message}
                onCamera={() => void handleUploadSlot('front', 'idFrontKey', 'camera')}
                onLibrary={() => void handleUploadSlot('front', 'idFrontKey', 'library')}
                onPreview={() => {
                  if (previewUris.front) {
                    setViewerImage({ uri: previewUris.front, title: 'Ảnh mặt trước CCCD' });
                  }
                }}
              />

              <KycPhotoSlot
                label="2. Ảnh mặt sau CCCD *"
                uploaded={Boolean(backKey)}
                previewUri={previewUris.back}
                loading={uploadingSlot === 'back'}
                error={errors.idBackKey?.message}
                onCamera={() => void handleUploadSlot('back', 'idBackKey', 'camera')}
                onLibrary={() => void handleUploadSlot('back', 'idBackKey', 'library')}
                onPreview={() => {
                  if (previewUris.back) {
                    setViewerImage({ uri: previewUris.back, title: 'Ảnh mặt sau CCCD' });
                  }
                }}
              />

              <KycPhotoSlot
                label="3. Ảnh chân dung chụp trực tiếp *"
                uploaded={Boolean(selfieKey)}
                previewUri={previewUris.selfie}
                loading={uploadingSlot === 'selfie' || submitMutation.isPending}
                loadingLabel={submitMutation.isPending ? 'Đang đối chiếu khuôn mặt…' : undefined}
                disabled={!canTakeSelfie}
                hint={
                  canTakeSelfie || isPendingManualReview
                    ? undefined
                    : 'Điền đủ thông tin và chụp 2 mặt CCCD trước khi chụp chân dung.'
                }
                error={errors.selfieKey?.message}
                onCamera={() => void handleUploadSlot('selfie', 'selfieKey', 'camera')}
                onPreview={() => {
                  if (previewUris.selfie) {
                    setViewerImage({ uri: previewUris.selfie, title: 'Ảnh chân dung xác thực' });
                  }
                }}
              />

              {aiBusyLabel ? (
                <View style={styles.aiLoadingRow}>
                  <ActivityIndicator size="small" color={AgriColors.primary} />
                  <Text style={styles.aiLoadingText}>{aiBusyLabel}</Text>
                </View>
              ) : null}

              {frontOcrResult && !frontOcrResult.is_valid_format ? (
                <View style={styles.aiWarnBox}>
                  <Ionicons name="alert-circle" size={18} color="#B91C1C" />
                  <Text style={styles.aiWarnText}>
                    Hệ thống kiểm tra CCCD: {frontOcrResult.validation_error || 'Ảnh chưa rõ nét hoặc sai giấy tờ.'}
                  </Text>
                </View>
              ) : null}
            </View>

            <Pressable
              disabled={
                isPendingManualReview ||
                Boolean(duplicateIdError) ||
                submitMutation.isPending ||
                uploadingSlot !== null
              }
              onPress={() => void handleSubmit((vals) => submitMutation.mutate(vals))()}
              style={[
                styles.submitBtn,
                (isPendingManualReview || submitMutation.isPending || uploadingSlot !== null) &&
                  styles.submitBtnDisabled,
              ]}
            >
              {submitMutation.isPending ? (
                <View style={styles.submitLoadingRow}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  <Text style={styles.submitBtnText}>Hệ thống đang đối chiếu & xác thực...</Text>
                </View>
              ) : isPendingManualReview ? (
                <Text style={styles.submitBtnText}>Đang chờ quản trị viên duyệt</Text>
              ) : me?.kycStatus === 'RETRY_REQUIRED' ? (
                <Text style={styles.submitBtnText}>
                  Thử xác thực lại (Còn {me.kycRemainingFaceAttempts ?? 1} lần)
                </Text>
              ) : (
                <Text style={styles.submitBtnText}>
                  {hasExistingKyc ? 'Cập nhật & Xác thực hệ thống' : 'Gửi xác thực danh tính'}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ImagePreviewModal
        visible={Boolean(viewerImage)}
        uri={viewerImage?.uri ?? null}
        title={viewerImage?.title}
        onClose={() => setViewerImage(null)}
      />
    </SafeAreaView>
  );
}

function KycPhotoSlot({
  label,
  uploaded,
  previewUri,
  loading,
  loadingLabel,
  disabled = false,
  hint,
  error,
  onCamera,
  onLibrary,
  onPreview,
}: {
  label: string;
  uploaded: boolean;
  previewUri: string | null;
  loading: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  hint?: string;
  error?: string;
  onCamera: () => void;
  /** Left out for the selfie, which must be taken live. */
  onLibrary?: () => void;
  onPreview: () => void;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.uploadBox}>
        <View style={styles.uploadStatusRow}>
          <Ionicons
            name={uploaded ? 'checkmark-circle' : 'id-card-outline'}
            size={20}
            color={uploaded ? AgriColors.primary : UI.color.textSubtle}
          />
          <Text style={styles.uploadStatusText}>
            {loadingLabel ?? (uploaded ? 'Đã tải ảnh lên kho bảo mật' : 'Chưa có ảnh')}
          </Text>
          {loading ? <ActivityIndicator size="small" color={AgriColors.primary} /> : null}
        </View>

        {hint ? <Text style={styles.uploadHint}>{hint}</Text> : null}

        <View style={styles.uploadActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: loading || disabled }}
            disabled={loading || disabled}
            onPress={onCamera}
            style={[styles.uploadBtn, loading || disabled ? styles.uploadBtnDisabled : null]}
          >
            <Ionicons name="camera-outline" size={16} color={UI.color.text} />
            <Text style={styles.uploadBtnText}>Chụp ảnh</Text>
          </Pressable>
          {onLibrary ? (
            <Pressable disabled={loading} onPress={onLibrary} style={styles.uploadBtn}>
              <Ionicons name="images-outline" size={16} color={UI.color.text} />
              <Text style={styles.uploadBtnText}>Thư viện</Text>
            </Pressable>
          ) : null}
        </View>

        {previewUri ? (
          <Pressable
            onPress={onPreview}
            accessibilityRole="button"
            accessibilityLabel={`Xem phóng to ${label}`}
            style={({ pressed }) => [
              styles.thumbnailRow,
              pressed ? styles.thumbnailPressed : null,
            ]}
          >
            <Image source={{ uri: previewUri }} style={styles.thumbnailImage} resizeMode="cover" />
            <View style={styles.thumbnailInfo}>
              <Text style={styles.thumbnailHint}>Bấm vào ảnh để xem phóng to</Text>
              <View style={styles.zoomTag}>
                <Ionicons name="expand-outline" size={13} color={AgriColors.primary} />
                <Text style={styles.zoomTagText}>Phóng to</Text>
              </View>
            </View>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F6F8' },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 36,
  },
  container: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    gap: 14,
  },
  statusCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  statusTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  statusSub: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  rejectReason: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  fieldWrap: {
    gap: 5,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
  },
  fieldError: {
    fontSize: 12,
    color: UI.color.dangerText,
  },
  switchAccountBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  switchAccountBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  logoutTopBtn: {
    minWidth: 84,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    paddingHorizontal: 6,
  },
  logoutTopBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: UI.color.danger,
  },
  uploadBtnDisabled: {
    opacity: 0.45,
  },
  uploadHint: {
    fontSize: 12,
    lineHeight: 17,
    color: UI.color.textMuted,
  },
  uploadBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    padding: 12,
    gap: 8,
  },
  uploadStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  uploadStatusText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: '#374151',
  },
  uploadActions: {
    flexDirection: 'row',
    gap: 8,
  },
  uploadBtn: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  uploadBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111827',
  },
  thumbnailRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  thumbnailPressed: {
    opacity: 0.78,
  },
  thumbnailImage: {
    width: 76,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  thumbnailInfo: {
    flex: 1,
    gap: 4,
  },
  thumbnailHint: {
    fontSize: 12,
    color: '#4B5563',
  },
  zoomTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  zoomTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: AgriColors.primary,
  },
  submitBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  submitLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  aiLoadingText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
  },
  aiWarnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
  },
  aiWarnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#991B1B',
  },
  aiResultCard: {
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  aiResultPass: {
    backgroundColor: '#F0FDFA',
    borderColor: '#2DD4BF',
  },
  aiResultFail: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  aiResultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiResultTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  aiResultReason: {
    fontSize: 12,
    lineHeight: 17,
    color: '#374151',
  },
  aiRecheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  aiRecheckText: {
    fontSize: 13,
    fontWeight: '700',
    color: AgriColors.primary,
  },
});
