import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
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

import { extractKycDocumentAi } from '../../api/kycAi';
import {
  createPartnerDrone,
  extractApiErrorMessage,
  fetchMyDroneDetail,
  fetchMyPartnerProfile,
  updatePartnerDrone,
  type CropCapabilityInput,
  type DroneCropType,
} from '../../api/partner';
import { DatePickerField } from '../../components/DatePickerField';
import { AgriColors } from '../../constants/theme';
import {
  pickAndUploadKycDocument,
  pickAndUploadPublicPhoto,
  type PickSource,
} from '../../features/partner/imagePickerUpload';
import { createDroneFormSchema, type DroneFormValues } from '../../features/partner/schemas';
import { UI } from '../../ui/tokens';

const CROP_OPTIONS: ReadonlyArray<{ type: DroneCropType; label: string; hint: string }> = [
  { type: 'RICE', label: 'Lúa', hint: 'Cây lương thực tán thấp' },
  { type: 'DURIAN', label: 'Sầu riêng', hint: 'Cây ăn quả tán cao' },
  { type: 'MANGO', label: 'Xoài', hint: 'Cây ăn quả tán rộng' },
];

type CropDraftMap = Record<
  DroneCropType,
  { enabled: boolean; swathWidthM: string; productivityHaPerHour: string }
>;

function createEmptyCropDrafts(): CropDraftMap {
  return {
    RICE: { enabled: false, swathWidthM: '', productivityHaPerHour: '' },
    DURIAN: { enabled: false, swathWidthM: '', productivityHaPerHour: '' },
    MANGO: { enabled: false, swathWidthM: '', productivityHaPerHour: '' },
  };
}

export default function DroneFormScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id?: string }>();
  const droneId = typeof params.id === 'string' && params.id.length > 0 ? params.id : undefined;

  const [uploadingRegDoc, setUploadingRegDoc] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropDrafts, setCropDrafts] = useState<CropDraftMap>(createEmptyCropDrafts);
  const [cropError, setCropError] = useState<string | null>(null);
  const [showAddAnotherModal, setShowAddAnotherModal] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['partner-me'],
    queryFn: fetchMyPartnerProfile,
    retry: false,
  });

  const droneQuery = useQuery({
    queryKey: ['partner-drone', droneId],
    queryFn: () => fetchMyDroneDetail(droneId!),
    enabled: Boolean(droneId),
    retry: false,
  });

  const partnerLicenseClass = profileQuery.data?.license?.licenseClass ?? null;
  const schema = useMemo(
    () => createDroneFormSchema(partnerLicenseClass),
    [partnerLicenseClass],
  );

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<DroneFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      brand: '',
      modelName: '',
      serialNumber: '',
      registrationNo: '',
      registrationExpiryDate: '',
      registrationDocKey: '',
      nickname: '',
      maxTakeoffWeightKg: '',
      tankCapacityL: '',
      swathWidthM: '',
      productivityHaPerHour: '',
      imageUrl: '',
    },
  });

  useEffect(() => {
    const d = droneQuery.data;
    if (!d) return;
    reset({
      brand: d.brand,
      modelName: d.modelName,
      serialNumber: d.serialNumber,
      registrationNo: d.registrationNo ?? '',
      registrationExpiryDate: d.registrationExpiryDate ?? '',
      registrationDocKey: d.registrationDocKey ?? '',
      nickname: d.nickname ?? '',
      maxTakeoffWeightKg: d.maxTakeoffWeightKg != null ? String(d.maxTakeoffWeightKg) : '',
      tankCapacityL: d.tankCapacityL != null ? String(d.tankCapacityL) : '',
      swathWidthM: d.swathWidthM != null ? String(d.swathWidthM) : '',
      productivityHaPerHour: d.productivityHaPerHour != null ? String(d.productivityHaPerHour) : '',
      imageUrl: d.imageUrl ?? '',
    });
    const hydrated = createEmptyCropDrafts();
    for (const c of d.crops ?? []) {
      hydrated[c.cropType] = {
        enabled: true,
        swathWidthM: String(c.swathWidthM),
        productivityHaPerHour: String(c.productivityHaPerHour),
      };
    }
    setCropDrafts(hydrated);
    setCropError(null);
  }, [droneQuery.data, reset]);

  const validateAndBuildCrops = (): CropCapabilityInput[] | null => {
    const selected: CropCapabilityInput[] = [];
    for (const opt of CROP_OPTIONS) {
      const draft = cropDrafts[opt.type];
      if (!draft.enabled) continue;
      const swath = Number(draft.swathWidthM.trim());
      const prod = Number(draft.productivityHaPerHour.trim());
      if (!Number.isFinite(swath) || swath <= 0 || !Number.isFinite(prod) || prod <= 0) {
        setCropError(
          `Vui lòng nhập bề rộng phun (> 0 m) và năng suất (> 0 ha/giờ) cho cây ${opt.label}.`,
        );
        return null;
      }
      selected.push({
        cropType: opt.type,
        swathWidthM: swath,
        productivityHaPerHour: prod,
      });
    }
    if (selected.length === 0) {
      setCropError('Vui lòng chọn ít nhất 1 loại cây trồng mà máy bay có thể phun.');
      return null;
    }
    setCropError(null);
    return selected;
  };

  const resetForNextDrone = () => {
    reset({
      brand: '',
      modelName: '',
      serialNumber: '',
      registrationNo: '',
      registrationExpiryDate: '',
      registrationDocKey: '',
      nickname: '',
      maxTakeoffWeightKg: '',
      tankCapacityL: '',
      swathWidthM: '',
      productivityHaPerHour: '',
      imageUrl: '',
    });
    setCropDrafts(createEmptyCropDrafts());
    setCropError(null);
    setShowAddAnotherModal(false);
  };

  const toggleCrop = (type: DroneCropType) => {
    const defaultSwath = watch('swathWidthM')?.trim() || '';
    const defaultProd = watch('productivityHaPerHour')?.trim() || '';
    setCropError(null);
    setCropDrafts((prev) => {
      const curr = prev[type];
      const nextEnabled = !curr.enabled;
      return {
        ...prev,
        [type]: {
          enabled: nextEnabled,
          swathWidthM: nextEnabled && !curr.swathWidthM ? defaultSwath : curr.swathWidthM,
          productivityHaPerHour:
            nextEnabled && !curr.productivityHaPerHour ? defaultProd : curr.productivityHaPerHour,
        },
      };
    });
  };

  const updateCropField = (
    type: DroneCropType,
    field: 'swathWidthM' | 'productivityHaPerHour',
    value: string,
  ) => {
    setCropError(null);
    setCropDrafts((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        [field]: value,
      },
    }));
  };

  const submitMutation = useMutation({
    mutationFn: async (args: { values: DroneFormValues; crops: CropCapabilityInput[] }) => {
      const { values, crops } = args;
      const payload = {
        brand: values.brand.trim(),
        modelName: values.modelName.trim(),
        serialNumber: values.serialNumber.trim(),
        registrationNo: values.registrationNo.trim(),
        registrationExpiryDate: values.registrationExpiryDate.trim(),
        registrationDocKey: values.registrationDocKey.trim(),
        nickname: values.nickname?.trim() || null,
        maxTakeoffWeightKg: Number(values.maxTakeoffWeightKg),
        tankCapacityL: Number(values.tankCapacityL),
        swathWidthM: Number(values.swathWidthM),
        productivityHaPerHour: Number(values.productivityHaPerHour),
        imageUrl: values.imageUrl.trim(),
        crops,
      };
      return droneId ? updatePartnerDrone(droneId, payload) : createPartnerDrone(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['partner-me'] });
      if (droneId) {
        await queryClient.invalidateQueries({ queryKey: ['partner-drone', droneId] });
        Toast.show({
          type: 'success',
          text1: 'Đã cập nhật hồ sơ máy bay',
          text2: 'Thiết bị đang ở trạng thái chờ phê duyệt.',
        });
        router.back();
        return;
      }
      Toast.show({
        type: 'success',
        text1: 'Đã lưu máy bay mới',
        text2: 'Thiết bị đang ở trạng thái chờ phê duyệt.',
      });
      setShowAddAnotherModal(true);
    },
    onError: (err) => {
      Toast.show({
        type: 'error',
        text1: 'Không thể lưu thông tin máy bay',
        text2: extractApiErrorMessage(err),
      });
    },
  });

  const handleUploadRegDoc = async (source: PickSource) => {
    try {
      setUploadingRegDoc(true);
      const uploaded = await pickAndUploadKycDocument(source);
      if (uploaded) {
        setValue('registrationDocKey', uploaded.remoteValue, { shouldValidate: true });
        Toast.show({ type: 'success', text1: 'Đã tải ảnh giấy đăng ký — Gemini AI đang quét OCR...' });
        try {
          const ocr = await extractKycDocumentAi(uploaded.remoteValue, 'DRONE_REG');
          if (!ocr.is_valid_format) {
            Toast.show({
              type: 'error',
              text1: 'Ảnh giấy đăng ký Drone chưa đạt',
              text2: ocr.validation_error || 'Ảnh mờ hoặc sai loại giấy chứng nhận.',
            });
          } else {
            if (ocr.document_number) setValue('registrationNo', ocr.document_number, { shouldValidate: true });
            if (ocr.expiry_date) setValue('registrationExpiryDate', ocr.expiry_date, { shouldValidate: true });
            if (ocr.drone_model) setValue('modelName', ocr.drone_model, { shouldValidate: true });
            Toast.show({
              type: 'success',
              text1: `AI đã trích xuất giấy đăng ký (${Math.round(ocr.ocr_confidence)}%)`,
              text2: 'Đã tự điền số đăng ký, hạn dùng và dòng máy bay.',
            });
          }
        } catch {
          // Cho phép người dùng tự điền nếu AI không phản hồi
        }
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Tải ảnh thất bại',
        text2: extractApiErrorMessage(err),
      });
    } finally {
      setUploadingRegDoc(false);
    }
  };

  const handleUploadDronePhoto = async (source: PickSource) => {
    try {
      setUploadingPhoto(true);
      const uploaded = await pickAndUploadPublicPhoto(source);
      if (uploaded) {
        setValue('imageUrl', uploaded.remoteValue, { shouldValidate: true });
        Toast.show({ type: 'success', text1: 'Đã tải ảnh máy bay' });
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Tải ảnh máy thất bại',
        text2: extractApiErrorMessage(err),
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const regDocKey = watch('registrationDocKey');
  const imageUrl = watch('imageUrl');
  const existingDrone = droneQuery.data;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={22} color={UI.color.text} />
          </Pressable>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {droneId ? 'Chỉnh sửa hồ sơ máy bay' : 'Thêm máy bay mới'}
          </Text>
          <View style={styles.topBarRightPlaceholder} />
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.container}>
            {existingDrone?.stateLabel === 'DOC_REJECTED' ? (
              <View style={styles.rejectedBanner}>
                <Ionicons name="alert-circle" size={20} color={UI.color.danger} />
                <View style={styles.bannerTextWrap}>
                  <Text style={styles.rejectedTitle}>Hồ sơ máy bay bị từ chối</Text>
                  <Text style={styles.rejectedBody}>
                    Lý do: {existingDrone.reviewNote || 'Vui lòng kiểm tra lại giấy tờ và gửi lại.'}
                  </Text>
                </View>
              </View>
            ) : null}

            {partnerLicenseClass === 'BASIC_UNDER_2KG' ? (
              <View style={styles.infoBanner}>
                <Ionicons name="information-circle-outline" size={20} color="#0F766E" />
                <Text style={styles.infoBody}>
                  Hồ sơ bay của bạn đang ở hạng cơ bản (&lt; 2 kg). Để đăng ký máy bay từ 2 kg trở lên,
                  vui lòng nâng hạng giấy phép sang Điều khiển bằng thiết bị.
                </Text>
              </View>
            ) : null}

            {/* Nhóm 1: Định danh & Giấy đăng ký */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>1. Định danh & Giấy chứng nhận đăng ký</Text>

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FormField label="Hãng *" error={errors.brand?.message}>
                    <Controller
                      control={control}
                      name="brand"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="DJI"
                          placeholderTextColor="#9CA3AF"
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </FormField>
                </View>

                <View style={styles.col}>
                  <FormField label="Dòng máy *" error={errors.modelName?.message}>
                    <Controller
                      control={control}
                      name="modelName"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="Agras T50"
                          placeholderTextColor="#9CA3AF"
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </FormField>
                </View>
              </View>

              <FormField label="Số sê-ri máy (không trùng) *" error={errors.serialNumber?.message}>
                <Controller
                  control={control}
                  name="serialNumber"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="SN-T50-2026001"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="characters"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Số giấy chứng nhận đăng ký *"
                error={errors.registrationNo?.message}
              >
                <Controller
                  control={control}
                  name="registrationNo"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="VN-DRONE-00891"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="characters"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Ngày hết hạn giấy đăng ký *"
                error={errors.registrationExpiryDate?.message}
              >
                <Controller
                  control={control}
                  name="registrationExpiryDate"
                  render={({ field: { onChange, value } }) => (
                    <DatePickerField
                      value={value}
                      onChange={onChange}
                      placeholder="Chọn ngày hết hạn giấy đăng ký"
                      minimumDate={new Date()}
                      modalTitle="Ngày hết hạn giấy đăng ký"
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Ảnh giấy chứng nhận đăng ký *"
                error={errors.registrationDocKey?.message}
              >
                <View style={styles.uploadBox}>
                  <View style={styles.uploadStatusRow}>
                    <Ionicons
                      name={regDocKey ? 'checkmark-circle' : 'document-text-outline'}
                      size={20}
                      color={regDocKey ? AgriColors.primary : UI.color.textSubtle}
                    />
                    <Text style={styles.uploadStatusText} numberOfLines={1}>
                      {regDocKey ? 'Đã đính kèm giấy chứng nhận đăng ký' : 'Chưa tải ảnh giấy đăng ký'}
                    </Text>
                  </View>

                  <View style={styles.uploadActions}>
                    <Pressable
                      disabled={uploadingRegDoc}
                      onPress={() => void handleUploadRegDoc('camera')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="camera-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Chụp ảnh</Text>
                    </Pressable>
                    <Pressable
                      disabled={uploadingRegDoc}
                      onPress={() => void handleUploadRegDoc('library')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="images-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Thư viện</Text>
                    </Pressable>
                  </View>
                  {uploadingRegDoc ? (
                    <ActivityIndicator size="small" color={AgriColors.primary} />
                  ) : null}
                </View>
              </FormField>
            </View>

            {/* Nhóm 2: Thông số kỹ thuật phun */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>2. Thông số kỹ thuật & Năng suất</Text>

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FormField
                    label="KL cất cánh (kg) *"
                    error={errors.maxTakeoffWeightKg?.message}
                  >
                    <Controller
                      control={control}
                      name="maxTakeoffWeightKg"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="92.5"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="decimal-pad"
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </FormField>
                </View>

                <View style={styles.col}>
                  <FormField label="Dung tích bình (L) *" error={errors.tankCapacityL?.message}>
                    <Controller
                      control={control}
                      name="tankCapacityL"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="40"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="decimal-pad"
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </FormField>
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FormField label="Bề rộng phun (m) *" error={errors.swathWidthM?.message}>
                    <Controller
                      control={control}
                      name="swathWidthM"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="9.0"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="decimal-pad"
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </FormField>
                </View>

                <View style={styles.col}>
                  <FormField
                    label="Năng suất (ha/giờ) *"
                    error={errors.productivityHaPerHour?.message}
                  >
                    <Controller
                      control={control}
                      name="productivityHaPerHour"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="21.0"
                          placeholderTextColor="#9CA3AF"
                          keyboardType="decimal-pad"
                          value={value}
                          onBlur={onBlur}
                          onChangeText={onChange}
                        />
                      )}
                    />
                  </FormField>
                </View>
              </View>

              <FormField label="Ảnh thực tế máy bay *" error={errors.imageUrl?.message}>
                <View style={styles.uploadBox}>
                  {imageUrl ? (
                    <Image
                      source={{ uri: imageUrl }}
                      style={styles.previewImage}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={styles.uploadStatusRow}>
                      <Ionicons name="image-outline" size={20} color={UI.color.textSubtle} />
                      <Text style={styles.uploadStatusText}>Chưa có ảnh máy bay</Text>
                    </View>
                  )}

                  <View style={styles.uploadActions}>
                    <Pressable
                      disabled={uploadingPhoto}
                      onPress={() => void handleUploadDronePhoto('camera')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="camera-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Chụp ảnh máy</Text>
                    </Pressable>
                    <Pressable
                      disabled={uploadingPhoto}
                      onPress={() => void handleUploadDronePhoto('library')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="images-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Chọn ảnh</Text>
                    </Pressable>
                  </View>
                  {uploadingPhoto ? (
                    <ActivityIndicator size="small" color={AgriColors.primary} />
                  ) : null}
                </View>
              </FormField>
            </View>

            {/* Nhóm 3: Cây trồng phun được & thông số từng loại cây */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>3. Cây trồng phun được & thông số từng cây *</Text>
              <Text style={styles.sectionHint}>
                Chọn loại cây máy bay hỗ trợ và khai báo bề rộng phun, năng suất riêng cho từng cây để
                quản trị viên kiểm duyệt.
              </Text>

              {CROP_OPTIONS.map((opt) => {
                const draft = cropDrafts[opt.type];
                const existingCap = existingDrone?.crops?.find((c) => c.cropType === opt.type);
                return (
                  <View
                    key={opt.type}
                    style={[styles.cropBox, draft.enabled && styles.cropBoxActive]}
                  >
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: draft.enabled }}
                      onPress={() => toggleCrop(opt.type)}
                      style={styles.cropHeaderRow}
                    >
                      <Ionicons
                        name={draft.enabled ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={draft.enabled ? AgriColors.primary : '#9CA3AF'}
                      />
                      <View style={styles.cropLabelWrap}>
                        <Text style={styles.cropLabel}>{opt.label}</Text>
                        <Text style={styles.cropHint}>{opt.hint}</Text>
                      </View>
                      {existingCap ? (
                        <View
                          style={[
                            styles.cropStatePill,
                            existingCap.state === 'APPROVED'
                              ? styles.cropStateApproved
                              : existingCap.state === 'DOC_REJECTED'
                                ? styles.cropStateRejected
                                : styles.cropStatePending,
                          ]}
                        >
                          <Text style={styles.cropStateText}>
                            {existingCap.state === 'APPROVED'
                              ? 'Đã duyệt'
                              : existingCap.state === 'DOC_REJECTED'
                                ? 'Từ chối'
                                : 'Chờ duyệt'}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>

                    {existingCap?.state === 'DOC_REJECTED' && existingCap.reviewNote ? (
                      <Text style={styles.cropRejectNote}>
                        Lý do từ chối: {existingCap.reviewNote}
                      </Text>
                    ) : null}

                    {draft.enabled ? (
                      <View style={styles.twoCol}>
                        <View style={styles.col}>
                          <Text style={styles.subFieldLabel}>Bề rộng phun (m) *</Text>
                          <TextInput
                            style={styles.input}
                            placeholder="9.0"
                            placeholderTextColor="#9CA3AF"
                            keyboardType="decimal-pad"
                            value={draft.swathWidthM}
                            onChangeText={(v) => updateCropField(opt.type, 'swathWidthM', v)}
                          />
                        </View>
                        <View style={styles.col}>
                          <Text style={styles.subFieldLabel}>Năng suất (ha/giờ) *</Text>
                          <TextInput
                            style={styles.input}
                            placeholder="21.0"
                            placeholderTextColor="#9CA3AF"
                            keyboardType="decimal-pad"
                            value={draft.productivityHaPerHour}
                            onChangeText={(v) =>
                              updateCropField(opt.type, 'productivityHaPerHour', v)
                            }
                          />
                        </View>
                      </View>
                    ) : null}
                  </View>
                );
              })}

              {cropError ? <Text style={styles.fieldError}>{cropError}</Text> : null}
            </View>

            <Pressable
              disabled={submitMutation.isPending || uploadingRegDoc || uploadingPhoto}
              onPress={() =>
                void handleSubmit((vals) => {
                  const crops = validateAndBuildCrops();
                  if (!crops) return;
                  submitMutation.mutate({ values: vals, crops });
                })()
              }
              style={({ pressed }) => [
                styles.submitBtn,
                (submitMutation.isPending || uploadingRegDoc || uploadingPhoto) &&
                  styles.submitBtnDisabled,
                pressed && styles.submitBtnPressed,
              ]}
            >
              {submitMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {existingDrone?.stateLabel === 'DOC_REJECTED'
                    ? 'Cập nhật & Gửi duyệt lại'
                    : droneId
                      ? 'Lưu thay đổi máy bay'
                      : 'Gửi hồ sơ máy bay'}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showAddAnotherModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setShowAddAnotherModal(false);
          router.back();
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Ionicons name="checkmark-circle" size={38} color={AgriColors.primary} />
            </View>
            <Text style={styles.modalTitle}>Đã lưu máy bay (Chờ duyệt)</Text>
            <Text style={styles.modalBody}>
              Hồ sơ máy bay đã được gửi cho quản trị viên xét duyệt. Bạn có muốn thêm máy bay khác
              không?
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setShowAddAnotherModal(false);
                  router.back();
                }}
                style={styles.modalSecondaryBtn}
              >
                <Text style={styles.modalSecondaryText}>Không, về danh sách</Text>
              </Pressable>
              <Pressable onPress={resetForNextDrone} style={styles.modalPrimaryBtn}>
                <Text style={styles.modalPrimaryText}>Có, thêm máy khác</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function FormField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  flex: {
    flex: 1,
  },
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
  topBarRightPlaceholder: {
    width: 40,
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
  rejectedBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: UI.color.dangerSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  bannerTextWrap: {
    flex: 1,
    gap: 3,
  },
  rejectedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: UI.color.danger,
  },
  rejectedBody: {
    fontSize: 13,
    color: '#7F1D1D',
    lineHeight: 18,
  },
  infoBody: {
    flex: 1,
    fontSize: 12,
    color: '#0F766E',
    lineHeight: 17,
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
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
    minWidth: 0,
  },
  uploadBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    padding: 12,
    gap: 10,
  },
  previewImage: {
    width: '100%',
    height: 150,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
  },
  uploadStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  uploadStatusText: {
    flex: 1,
    fontSize: 13,
    color: '#374151',
    fontWeight: '500',
  },
  uploadActions: {
    flexDirection: 'row',
    gap: 8,
  },
  uploadBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 10,
  },
  uploadBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111827',
  },
  submitBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnPressed: {
    opacity: 0.88,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sectionHint: {
    fontSize: 12,
    color: UI.color.textSubtle,
    lineHeight: 17,
  },
  cropBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    padding: 12,
    gap: 10,
  },
  cropBoxActive: {
    borderColor: '#2DD4BF',
    backgroundColor: '#F0FDFA',
  },
  cropHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cropLabelWrap: {
    flex: 1,
  },
  cropLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  cropHint: {
    fontSize: 12,
    color: '#6B7280',
  },
  cropStatePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  cropStateApproved: {
    backgroundColor: '#CCFBF1',
  },
  cropStateRejected: {
    backgroundColor: '#FEE2E2',
  },
  cropStatePending: {
    backgroundColor: '#FEF3C7',
  },
  cropStateText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#111827',
  },
  cropRejectNote: {
    fontSize: 12,
    color: '#B91C1C',
    lineHeight: 17,
  },
  subFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    padding: 20,
    gap: 12,
    alignItems: 'center',
  },
  modalIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
  },
  modalBody: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 19,
  },
  modalActions: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalSecondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  modalSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    textAlign: 'center',
  },
  modalPrimaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  modalPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
});
