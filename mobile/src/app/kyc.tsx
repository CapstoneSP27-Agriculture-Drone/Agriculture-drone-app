import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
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
import Toast from 'react-native-toast-message';

import {
  compareKycFacesAi,
  extractKycDocumentAi,
  type FaceCompareResult,
  type OcrDocumentResult,
} from '../api/kycAi';
import { extractApiErrorMessage } from '../api/partner';
import { fetchMyUser, submitMyKyc, type KycStatus } from '../api/user';
import { ImagePreviewModal } from '../components/ImagePreviewModal';
import { AgriColors } from '../constants/theme';
import { kycFormSchema, type KycFormValues } from '../features/auth/schema';
import { pickAndUploadKycDocument, type PickSource } from '../features/partner/imagePickerUpload';
import { resolveKycPreviewUri, saveKycPreviewUri } from '../features/partner/kycPreviewCache';
import { UI } from '../ui/tokens';

function kycStatusBannerMeta(status?: KycStatus) {
  switch (status) {
    case 'APPROVED':
      return {
        title: 'Đã xác thực danh tính',
        sub: 'Tài khoản của bạn đã đủ điều kiện pháp lý cơ bản cho cả 4 luồng dịch vụ.',
        bg: '#F0FDFA',
        border: '#2DD4BF',
        color: '#0F766E',
      };
    case 'PENDING':
      return {
        title: 'Đang chờ quản trị viên phê duyệt',
        sub: 'Hồ sơ căn cước & ảnh chân dung đã được gửi. Bạn có thể cập nhật lại nếu cần.',
        bg: '#FEF3C7',
        border: '#FDE68A',
        color: '#B45309',
      };
    case 'REJECTED':
      return {
        title: 'Hồ sơ xác thực bị từ chối',
        sub: 'Vui lòng xem lý do bên dưới, chụp lại ảnh rõ nét và gửi lại.',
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

export default function KycVerificationScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [uploadingSlot, setUploadingSlot] = useState<'front' | 'back' | 'selfie' | null>(null);
  const [aiBusyLabel, setAiBusyLabel] = useState<string | null>(null);
  const [frontOcrResult, setFrontOcrResult] = useState<OcrDocumentResult | null>(null);
  const [faceResult, setFaceResult] = useState<FaceCompareResult | null>(null);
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
    setValue,
    watch,
    formState: { errors },
  } = useForm<KycFormValues>({
    resolver: zodResolver(kycFormSchema),
    defaultValues: {
      fullName: '',
      idNumber: '',
      idFrontKey: '',
      idBackKey: '',
      selfieKey: '',
    },
  });

  useEffect(() => {
    if (!me) return;
    reset({
      fullName: me.fullName ?? '',
      idNumber: me.kycIdNumber ?? '',
      idFrontKey: me.kycFrontKey ?? '',
      idBackKey: me.kycBackKey ?? '',
      selfieKey: me.kycSelfieKey ?? '',
    });

    let active = true;
    void Promise.all([
      resolveKycPreviewUri(me.kycFrontKey),
      resolveKycPreviewUri(me.kycBackKey),
      resolveKycPreviewUri(me.kycSelfieKey),
    ]).then(([front, back, selfie]) => {
      if (!active) return;
      setPreviewUris((prev) => ({
        front: front ?? prev.front,
        back: back ?? prev.back,
        selfie: selfie ?? prev.selfie,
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
        idFrontKey: values.idFrontKey.trim(),
        idBackKey: values.idBackKey.trim(),
        selfieKey: values.selfieKey.trim(),
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['user-me'], updated);
      await queryClient.invalidateQueries({ queryKey: ['partner-me'] });
      if (updated.kycStatus === 'APPROVED') {
        Toast.show({
          type: 'success',
          text1: 'Xác thực danh tính thành công!',
          text2: 'AI xác nhận khuôn mặt khớp ≥ 85% và đã tự động duyệt hồ sơ của bạn.',
        });
      } else {
        Toast.show({
          type: 'success',
          text1: 'Đã gửi hồ sơ xác thực danh tính',
          text2: 'Hồ sơ chuyển sang Quản trị viên kiểm tra và phê duyệt thủ công.',
        });
      }
      router.back();
    },
    onError: (err) => {
      Toast.show({
        type: 'error',
        text1: 'Gửi hồ sơ xác thực thất bại',
        text2: extractApiErrorMessage(err),
      });
    },
  });

  const runFaceComparison = async (cccdKey: string, selfieStorageKey: string) => {
    try {
      setAiBusyLabel('Đang đối chiếu khuôn mặt bằng Gemini AI...');
      const res = await compareKycFacesAi(cccdKey, selfieStorageKey);
      setFaceResult(res);
      if (res.isBothImgIDCard) {
        Toast.show({
          type: 'error',
          text1: 'Cảnh báo gian lận ảnh xác thực',
          text2: res.reason || 'Vui lòng chụp ảnh chân dung người thật thay vì ảnh CCCD.',
        });
      } else if (res.isMatch) {
        Toast.show({
          type: 'success',
          text1: `Khuôn mặt khớp ${Math.round(res.similarity)}%`,
          text2: res.reason,
        });
      } else {
        Toast.show({
          type: 'info',
          text1: `Độ khớp khuôn mặt thấp (${Math.round(res.similarity)}%)`,
          text2: res.reason,
        });
      }
    } catch (err) {
      Toast.show({
        type: 'info',
        text1: 'Chưa thể đối chiếu khuôn mặt tự động',
        text2: extractApiErrorMessage(err, 'Hồ sơ vẫn có thể gửi để Quản trị viên duyệt thủ công.'),
      });
    } finally {
      setAiBusyLabel(null);
    }
  };

  const handleUploadSlot = async (
    slot: 'front' | 'back' | 'selfie',
    fieldName: 'idFrontKey' | 'idBackKey' | 'selfieKey',
    source: PickSource,
  ) => {
    try {
      setUploadingSlot(slot);
      const uploaded = await pickAndUploadKycDocument(source);
      if (!uploaded) {
        return;
      }
      setValue(fieldName, uploaded.remoteValue, { shouldValidate: true });
      setPreviewUris((prev) => ({ ...prev, [slot]: uploaded.localUri }));
      void saveKycPreviewUri(uploaded.remoteValue, uploaded.localUri);
      Toast.show({ type: 'success', text1: 'Tải ảnh thành công' });

      // Tự động gọi Gemini OCR cho CCCD mặt trước / mặt sau
      if (slot === 'front' || slot === 'back') {
        try {
          setAiBusyLabel(
            slot === 'front'
              ? 'Gemini AI đang đọc thông tin CCCD mặt trước...'
              : 'Gemini AI đang kiểm tra CCCD mặt sau...',
          );
          const ocr = await extractKycDocumentAi(
            uploaded.remoteValue,
            slot === 'front' ? 'CCCD_FRONT' : 'CCCD_BACK',
          );
          if (slot === 'front') {
            setFrontOcrResult(ocr);
          }
          if (!ocr.is_valid_format) {
            Toast.show({
              type: 'error',
              text1: 'Ảnh CCCD chưa đạt chuẩn',
              text2: ocr.validation_error || 'Ảnh bị mờ, lóa hoặc sai loại giấy tờ. Vui lòng chụp lại.',
            });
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
            Toast.show({
              type: 'success',
              text1: `AI đã tự điền CCCD (tin cậy ${Math.round(ocr.ocr_confidence)}%)`,
              text2: 'Vui lòng kiểm tra lại họ tên và số CCCD trước khi gửi.',
            });
          }
        } catch {
          // Cho phép người dùng nhập tay nếu AI đang bận
        } finally {
          setAiBusyLabel(null);
        }
      }

      // Khi đã có đủ CCCD mặt trước và ảnh Selfie -> tự động đối chiếu khuôn mặt
      const nextFrontKey = slot === 'front' ? uploaded.remoteValue : watch('idFrontKey');
      const nextSelfieKey = slot === 'selfie' ? uploaded.remoteValue : watch('selfieKey');
      if ((slot === 'front' || slot === 'selfie') && nextFrontKey && nextSelfieKey) {
        await runFaceComparison(nextFrontKey, nextSelfieKey);
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Không thể tải ảnh',
        text2: extractApiErrorMessage(err),
      });
    } finally {
      setUploadingSlot(null);
    }
  };

  const banner = kycStatusBannerMeta(me?.kycStatus);
  const hasExistingKyc = Boolean(me?.kycStatus && me.kycStatus !== 'UNSUBMITTED');
  const frontKey = watch('idFrontKey');
  const backKey = watch('idBackKey');
  const selfieKey = watch('selfieKey');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={UI.color.text} />
          </Pressable>
          <Text style={styles.topBarTitle}>Xác thực danh tính (CCCD)</Text>
          <View style={{ width: 40 }} />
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
                <Text style={styles.fieldLabel}>Số CCCD / CMND (9–12 số) *</Text>
                <Controller
                  control={control}
                  name="idNumber"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="092098001234"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="number-pad"
                      maxLength={12}
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
                {errors.idNumber?.message ? (
                  <Text style={styles.fieldError}>{errors.idNumber.message}</Text>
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
                label="3. Ảnh chân dung chụp thẳng rõ mặt *"
                uploaded={Boolean(selfieKey)}
                previewUri={previewUris.selfie}
                loading={uploadingSlot === 'selfie'}
                error={errors.selfieKey?.message}
                onCamera={() => void handleUploadSlot('selfie', 'selfieKey', 'camera')}
                onLibrary={() => void handleUploadSlot('selfie', 'selfieKey', 'library')}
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
                    AI kiểm tra CCCD: {frontOcrResult.validation_error || 'Ảnh chưa rõ nét hoặc sai giấy tờ.'}
                  </Text>
                </View>
              ) : null}

              {faceResult ? (
                <View
                  style={[
                    styles.aiResultCard,
                    faceResult.isMatch && !faceResult.isBothImgIDCard
                      ? styles.aiResultPass
                      : styles.aiResultFail,
                  ]}
                >
                  <View style={styles.aiResultHeader}>
                    <Ionicons
                      name={
                        faceResult.isMatch && !faceResult.isBothImgIDCard
                          ? 'shield-checkmark'
                          : 'warning'
                      }
                      size={18}
                      color={
                        faceResult.isMatch && !faceResult.isBothImgIDCard
                          ? '#0F766E'
                          : '#B91C1C'
                      }
                    />
                    <Text
                      style={[
                        styles.aiResultTitle,
                        {
                          color:
                            faceResult.isMatch && !faceResult.isBothImgIDCard
                              ? '#0F766E'
                              : '#B91C1C',
                        },
                      ]}
                    >
                      {faceResult.isBothImgIDCard
                        ? 'Phát hiện 2 ảnh đều là CCCD'
                        : faceResult.isMatch
                          ? `Đối chiếu khuôn mặt khớp (${Math.round(faceResult.similarity)}%)`
                          : `Khuôn mặt chưa khớp (${Math.round(faceResult.similarity)}%)`}
                    </Text>
                  </View>
                  <Text style={styles.aiResultReason}>{faceResult.reason}</Text>
                </View>
              ) : null}

              {frontKey && selfieKey && !aiBusyLabel ? (
                <Pressable
                  onPress={() => void runFaceComparison(frontKey, selfieKey)}
                  style={styles.aiRecheckBtn}
                >
                  <Ionicons name="sparkles-outline" size={16} color={AgriColors.primary} />
                  <Text style={styles.aiRecheckText}>Chạy lại đối chiếu khuôn mặt AI</Text>
                </Pressable>
              ) : null}
            </View>

            <Pressable
              disabled={submitMutation.isPending || uploadingSlot !== null}
              onPress={() => void handleSubmit((vals) => submitMutation.mutate(vals))()}
              style={[
                styles.submitBtn,
                (submitMutation.isPending || uploadingSlot !== null) && styles.submitBtnDisabled,
              ]}
            >
              {submitMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {hasExistingKyc ? 'Cập nhật' : 'Gửi xác thực danh tính'}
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
  error,
  onCamera,
  onLibrary,
  onPreview,
}: {
  label: string;
  uploaded: boolean;
  previewUri: string | null;
  loading: boolean;
  error?: string;
  onCamera: () => void;
  onLibrary: () => void;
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
            {uploaded ? 'Đã tải ảnh lên kho bảo mật' : 'Chưa có ảnh'}
          </Text>
          {loading ? <ActivityIndicator size="small" color={AgriColors.primary} /> : null}
        </View>

        <View style={styles.uploadActions}>
          <Pressable disabled={loading} onPress={onCamera} style={styles.uploadBtn}>
            <Ionicons name="camera-outline" size={16} color={UI.color.text} />
            <Text style={styles.uploadBtnText}>Chụp ảnh</Text>
          </Pressable>
          <Pressable disabled={loading} onPress={onLibrary} style={styles.uploadBtn}>
            <Ionicons name="images-outline" size={16} color={UI.color.text} />
            <Text style={styles.uploadBtnText}>Thư viện</Text>
          </Pressable>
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
