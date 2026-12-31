import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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

import { extractKycDocumentAi } from '../../api/kycAi';
import {
  extractApiErrorMessage,
  fetchMyPartnerProfile,
  registerPartnerProfile,
  updatePartnerProfile,
  type FlightPermitInfoResponse,
  type LicenseClass,
  type LicenseInfoResponse,
} from '../../api/partner';
import { fetchMyUser } from '../../api/user';
import { DatePickerField } from '../../components/DatePickerField';
import { ImagePreviewModal } from '../../components/ImagePreviewModal';
import { AgriColors } from '../../constants/theme';
import { getBestCurrentLocation } from '../../features/garden/locationHelper';
import { formatIsoDateVN } from '../../features/orders/orderHelpers';
import {
  buildCirclePolygonGeoJson,
  isGeneratedCircleGeoJson,
  ServiceAreaMapPicker,
} from '../../components/partner/ServiceAreaMapPicker';
import { pickAndUploadKycDocument, type PickSource } from '../../features/partner/imagePickerUpload';
import { resolveKycPreviewUri, saveKycPreviewUri } from '../../features/partner/kycPreviewCache';
import {
  flightProfileSchema,
  type FlightProfileFormValues,
} from '../../features/partner/schemas';
import { useAuth } from '../../features/auth/AuthProvider';
import { toast } from '../../ui/feedback';
import { UI } from '../../ui/tokens';

/** Phiên bản 0.1 (31/12/2026) · M_Đăng kí phi công v0.10: ngày sinh theo CCCD, giấy phép mới chờ duyệt riêng. */
export default function FlightProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut } = useAuth();

  const [uploadingLicense, setUploadingLicense] = useState(false);
  const [uploadingPermit, setUploadingPermit] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [licensePreviewUri, setLicensePreviewUri] = useState<string | null>(null);
  const [previewModalVisible, setPreviewModalVisible] = useState(false);
  const kycBlockedRef = useRef(false);

  const meQuery = useQuery({
    queryKey: ['user-me'],
    queryFn: fetchMyUser,
    retry: false,
  });

  const isKycApproved = meQuery.data?.kycStatus === 'APPROVED';

  useEffect(() => {
    if (meQuery.isLoading || !meQuery.isFetched) return;
    if (!isKycApproved && !kycBlockedRef.current) {
      kycBlockedRef.current = true;
      toast.warning(
        'Chưa thể đăng ký đối tác bay',
        'Hãy vui lòng xác minh danh tính trước khi trở thành đối tác nhé!',
      );
      router.back();
    }
  }, [meQuery.isLoading, meQuery.isFetched, isKycApproved, router]);

  const profileQuery = useQuery({
    queryKey: ['partner-me'],
    queryFn: fetchMyPartnerProfile,
    enabled: isKycApproved,
    retry: false,
  });

  const existing = profileQuery.data;
  const idCardBirthDate = meQuery.data?.kycDateOfBirth ?? '';
  const isRegistered = Boolean(existing?.registered);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FlightProfileFormValues>({
    resolver: zodResolver(flightProfileSchema),
    defaultValues: {
      displayName: '',
      contactPhone: '',
      dateOfBirth: '',
      licenseNo: '',
      licenseClass: 'EQUIPMENT_CONTROL',
      licenseIssuedDate: '',
      licenseExpiryDate: '',
      licenseStorageKey: '',
      issuingAuthority: '',
      baseLat: '',
      baseLng: '',
      serviceRadiusKm: '',
      serviceAreaGeojson: '',
      province: '',
      addressText: '',
      flightPermitNo: '',
      flightPermitExpiryDate: '',
      flightPermitStorageKey: '',
    },
  });

  const reverseFillLocationText = async (lat: number, lng: number, overwriteExisting: boolean) => {
    try {
      let nextProvince = '';
      let nextAddress = '';

      if (Platform.OS !== 'web') {
        const places = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        const first = places[0];
        if (first) {
          nextProvince = (first.region || first.city || '').trim();
          const parts = [first.street, first.district || first.subregion, first.city]
            .map((p) => (p ? p.trim() : ''))
            .filter(Boolean);
          nextAddress = Array.from(new Set(parts)).join(', ');
        }
      }

      if (!nextProvince || !nextAddress) {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=vi`,
        );
        if (res.ok) {
          const data = (await res.json()) as {
            address?: Record<string, string | undefined>;
          };
          const addr = data.address ?? {};
          nextProvince =
            nextProvince ||
            (addr.city || addr.state || addr.province || addr.county || '').trim();
          const addrParts = [
            addr.road,
            addr.suburb || addr.quarter || addr.village || addr.town,
            addr.city_district || addr.district || addr.county,
          ]
            .map((p) => (p ? p.trim() : ''))
            .filter(Boolean);
          nextAddress = nextAddress || Array.from(new Set(addrParts)).join(', ');
        }
      }

      const currentProvince = (watch('province') ?? '').trim();
      const currentAddress = (watch('addressText') ?? '').trim();
      if (nextProvince && (overwriteExisting || !currentProvince)) {
        setValue('province', nextProvince, { shouldValidate: true });
      }
      if (nextAddress && (overwriteExisting || !currentAddress)) {
        setValue('addressText', nextAddress, { shouldValidate: true });
      }
    } catch {
      // Không chặn luồng nếu không tra cứu ngược được tên địa danh
    }
  };

  useEffect(() => {
    if (!existing) return;
    if (!existing.registered) {
      reset({
        displayName: existing.displayName ?? meQuery.data?.fullName ?? '',
        contactPhone: existing.contactPhone ?? meQuery.data?.phone ?? '',
        dateOfBirth: idCardBirthDate,
        licenseNo: '',
        licenseClass: 'EQUIPMENT_CONTROL',
        licenseIssuedDate: '',
        licenseExpiryDate: '',
        licenseStorageKey: '',
        issuingAuthority: '',
        baseLat: '',
        baseLng: '',
        serviceRadiusKm: '',
        serviceAreaGeojson: '',
        province: existing.province ?? meQuery.data?.province ?? '',
        addressText: existing.addressText ?? meQuery.data?.addressText ?? '',
        flightPermitNo: '',
        flightPermitExpiryDate: '',
        flightPermitStorageKey: '',
      });
      return;
    }

    const savedCustomGeo =
      existing.serviceAreaGeojson &&
      !isGeneratedCircleGeoJson(
        existing.serviceAreaGeojson,
        existing.baseLat,
        existing.baseLng,
        existing.serviceRadiusKm,
      )
        ? existing.serviceAreaGeojson
        : '';

    // Giấy mới đang chờ duyệt thì sửa tiếp trên giấy đó; bị từ chối thì quay về giấy đang dùng.
    const license = pendingOr(existing.licenseUpdate, existing.license);
    const flightPermit = pendingOr(existing.flightPermitUpdate, existing.flightPermit);

    reset({
      displayName: existing.displayName ?? '',
      contactPhone: existing.contactPhone ?? '',
      dateOfBirth: idCardBirthDate || (existing.dateOfBirth ?? ''),
      licenseNo: license?.documentNo ?? '',
      licenseClass: license?.licenseClass ?? 'EQUIPMENT_CONTROL',
      licenseIssuedDate: license?.issuedDate ?? '',
      licenseExpiryDate: license?.expiryDate ?? '',
      licenseStorageKey: license?.storageKey ?? '',
      issuingAuthority: license?.issuingAuthority ?? '',
      baseLat: existing.baseLat != null ? String(existing.baseLat) : '',
      baseLng: existing.baseLng != null ? String(existing.baseLng) : '',
      serviceRadiusKm: existing.serviceRadiusKm != null ? String(existing.serviceRadiusKm) : '',
      serviceAreaGeojson: savedCustomGeo,
      province: existing.province ?? '',
      addressText: existing.addressText ?? '',
      flightPermitNo: flightPermit?.documentNo ?? '',
      flightPermitExpiryDate: flightPermit?.expiryDate ?? '',
      flightPermitStorageKey: flightPermit?.storageKey ?? '',
    });

    let active = true;
    void resolveKycPreviewUri(license?.storageKey).then((uri) => {
      if (active && uri) {
        setLicensePreviewUri(uri);
      }
    });
    return () => {
      active = false;
    };
  }, [existing, idCardBirthDate, reset]);

  const submitMutation = useMutation({
    mutationFn: async (values: FlightProfileFormValues) => {
      const permitNo = values.flightPermitNo?.trim() || null;
      const permitExp = values.flightPermitExpiryDate?.trim() || null;
      const permitKey = values.flightPermitStorageKey?.trim() || null;
      const latNum = Number(values.baseLat);
      const lngNum = Number(values.baseLng);
      const radiusNum = Number(values.serviceRadiusKm);
      const customGeo = values.serviceAreaGeojson?.trim() || null;
      const effectiveGeoJson = customGeo ?? buildCirclePolygonGeoJson(latNum, lngNum, radiusNum);

      const payload = {
        displayName: values.displayName.trim(),
        contactPhone: values.contactPhone.trim(),
        dateOfBirth: values.dateOfBirth.trim(),
        licenseNo: values.licenseNo.trim(),
        licenseClass: values.licenseClass,
        licenseIssuedDate: values.licenseIssuedDate?.trim() || null,
        licenseExpiryDate: values.licenseExpiryDate.trim(),
        licenseStorageKey: values.licenseStorageKey.trim(),
        issuingAuthority: values.issuingAuthority?.trim() || null,
        baseLat: latNum,
        baseLng: lngNum,
        serviceRadiusKm: radiusNum,
        serviceAreaGeojson: effectiveGeoJson,
        province: values.province?.trim() || null,
        addressText: values.addressText?.trim() || null,
        flightPermitNo: permitNo,
        flightPermitExpiryDate: permitExp,
        flightPermitStorageKey: permitKey,
      };
      const isApprovedPartner = isRegistered && existing?.verificationStatus === 'APPROVED';
      return isApprovedPartner ? updatePartnerProfile(payload) : registerPartnerProfile(payload);
    },
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['partner-me'] }),
        queryClient.invalidateQueries({ queryKey: ['user-me'] }),
      ]);
      if (saved.verificationStatus !== 'APPROVED') {
        toast.success('Đã gửi hồ sơ bay', 'Hồ sơ đang chờ quản trị viên phê duyệt.');
      } else if (saved.licenseUpdate?.reviewStatus === 'PENDING') {
        toast.success('Đã gửi giấy phép mới', 'Giấy phép cũ vẫn được dùng đến khi giấy mới được duyệt.');
      } else if (
        saved.flightPermitUpdate?.reviewStatus === 'PENDING' ||
        saved.flightPermit?.reviewStatus === 'PENDING'
      ) {
        toast.success('Đã gửi giấy phép bay', 'Giấy phép bay đang chờ quản trị viên phê duyệt.');
      } else {
        toast.success('Đã lưu hồ sơ bay');
      }
      router.back();
    },
    onError: (err) => {
      toast.error('Không thể gửi hồ sơ bay', extractApiErrorMessage(err));
    },
  });

  const handleUploadLicense = async (source: PickSource) => {
    try {
      setUploadingLicense(true);
      const uploaded = await pickAndUploadKycDocument(source);
      if (uploaded) {
        setValue('licenseStorageKey', uploaded.remoteValue, { shouldValidate: true });
        setLicensePreviewUri(uploaded.localUri);
        void saveKycPreviewUri(uploaded.remoteValue, uploaded.localUri);
        toast.info('Đã tải ảnh giấy phép', 'Hệ thống đang tự động đọc thông tin...');
        try {
          const ocr = await extractKycDocumentAi(uploaded.remoteValue, 'PILOT_LICENSE_B');
          if (!ocr.is_valid_format) {
            toast.error(
              'Ảnh giấy phép chưa đạt',
              ocr.validation_error || 'Ảnh mờ hoặc sai loại giấy phép.',
            );
          } else {
            if (ocr.document_number) setValue('licenseNo', ocr.document_number, { shouldValidate: true });
            if (ocr.issue_date) setValue('licenseIssuedDate', ocr.issue_date, { shouldValidate: true });
            if (ocr.expiry_date) setValue('licenseExpiryDate', ocr.expiry_date, { shouldValidate: true });
            toast.success(
              `Hệ thống đã đọc giấy phép (${Math.round(ocr.ocr_confidence)}%)`,
              'Kiểm tra lại số giấy phép và ngày hết hạn.',
            );
          }
        } catch {
          // Không chặn người dùng nhập tay nếu AI lỗi
        }
      }
    } catch (err) {
      toast.error(
        'Tải ảnh thất bại',
        extractApiErrorMessage(err, 'Không thể tải ảnh giấy phép.'),
      );
    } finally {
      setUploadingLicense(false);
    }
  };

  const handleUseCurrentGps = async () => {
    try {
      setLocatingGps(true);
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        toast.error('Chưa cấp quyền vị trí', 'Bật GPS hoặc nhập tọa độ thủ công.');
        return;
      }
      const fix = await getBestCurrentLocation(4500);
      setValue('baseLat', fix.lat.toFixed(6), { shouldValidate: true });
      setValue('baseLng', fix.lng.toFixed(6), { shouldValidate: true });
      void reverseFillLocationText(fix.lat, fix.lng, true);
      toast.success(
        fix.accuracyMeters != null
          ? `Đã lấy tọa độ GPS (±${fix.accuracyMeters} m)`
          : 'Đã lấy tọa độ GPS',
        `${fix.lat.toFixed(4)}, ${fix.lng.toFixed(4)}`,
      );
    } catch {
      toast.error('Không lấy được vị trí GPS', 'Kiểm tra dịch vụ định vị trên máy.');
    } finally {
      setLocatingGps(false);
    }
  };

  const handleUploadFlightPermit = async (source: PickSource) => {
    try {
      setUploadingPermit(true);
      const uploaded = await pickAndUploadKycDocument(source);
      if (uploaded) {
        setValue('flightPermitStorageKey', uploaded.remoteValue, { shouldValidate: true });
        toast.info('Đã tải ảnh giấy phép bay', 'Hệ thống đang tự động đọc thông tin...');
        try {
          const ocr = await extractKycDocumentAi(uploaded.remoteValue, 'FLIGHT_PERMIT');
          if (!ocr.is_valid_format) {
            toast.error(
              'Ảnh giấy phép bay chưa đạt',
              ocr.validation_error || 'Ảnh mờ hoặc sai loại giấy phép bay.',
            );
          } else {
            if (ocr.document_number) setValue('flightPermitNo', ocr.document_number, { shouldValidate: true });
            if (ocr.expiry_date) setValue('flightPermitExpiryDate', ocr.expiry_date, { shouldValidate: true });
            toast.success(
              `Hệ thống đã đọc giấy phép bay (${Math.round(ocr.ocr_confidence)}%)`,
              ocr.permit_area_description || 'Đã điền số phép và ngày hết hạn.',
            );
          }
        } catch {
          // Không chặn người dùng nhập tay nếu AI lỗi
        }
      }
    } catch (err) {
      toast.error(
        'Tải ảnh thất bại',
        extractApiErrorMessage(err, 'Không thể tải ảnh giấy phép bay.'),
      );
    } finally {
      setUploadingPermit(false);
    }
  };

  const selectedClass = watch('licenseClass');
  const licenseKey = watch('licenseStorageKey');
  const flightPermitKey = watch('flightPermitStorageKey');
  const baseLatStr = watch('baseLat');
  const baseLngStr = watch('baseLng');
  const radiusStr = watch('serviceRadiusKm');
  const serviceAreaGeojson = watch('serviceAreaGeojson');
  const today = new Date();

  if (meQuery.isLoading || !isKycApproved) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <View style={styles.guardLoadingWrap}>
          <ActivityIndicator size="large" color={AgriColors.primary} />
        </View>
      </SafeAreaView>
    );
  }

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
            {isRegistered ? 'Hồ sơ bay đối tác' : 'Trở thành đối tác'}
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
            {meQuery.data?.role === 'FARMER' ? (
              <View style={styles.rejectedBanner}>
                <Ionicons name="information-circle" size={20} color={UI.color.danger} />
                <View style={styles.bannerTextWrap}>
                  <Text style={styles.rejectedTitle}>Tài khoản này đang ở vai trò Khách hàng</Text>
                  <Text style={styles.rejectedBody}>
                    Vai trò tài khoản là cố định để không làm mất tài khoản Khách hàng của bạn. Để
                    làm Phi công, vui lòng đăng ký một tài khoản Phi công riêng (có thể dùng cùng số
                    CCCD).
                  </Text>
                  <Pressable
                    onPress={() => void signOut('PARTNER')}
                    style={[styles.uploadBtn, { marginTop: 8, alignSelf: 'flex-start' }]}
                  >
                    <Ionicons name="log-out-outline" size={16} color={UI.color.text} />
                    <Text style={styles.uploadBtnText}>Đăng ký tài khoản Phi công riêng</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {existing?.stateLabel === 'DOC_REJECTED' ? (
              <View style={styles.rejectedBanner}>
                <Ionicons name="alert-circle" size={20} color={UI.color.danger} />
                <View style={styles.bannerTextWrap}>
                  <Text style={styles.rejectedTitle}>Hồ sơ bị từ chối</Text>
                  <Text style={styles.rejectedBody}>
                    Lý do: {existing.verificationNote || 'Giấy tờ chưa hợp lệ. Vui lòng chỉnh sửa và gửi lại.'}
                  </Text>
                </View>
              </View>
            ) : null}

            {existing?.expiryWarnings && existing.expiryWarnings.length > 0 ? (
              <View style={styles.warningBanner}>
                <Ionicons name="warning-outline" size={20} color={UI.color.warning} />
                <View style={styles.bannerTextWrap}>
                  {existing.expiryWarnings.map((w) => (
                    <Text key={w} style={styles.warningBody}>
                      • {w}
                    </Text>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Nhóm 1: Thông tin cá nhân / đội bay */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>1. Thông tin chủ máy bay</Text>

              {meQuery.data?.kycIdNumber ? (
                <FormField label="Số CCCD / CMND đã xác thực">
                  <TextInput
                    style={[styles.input, { backgroundColor: '#F3F4F6', color: '#4B5563' }]}
                    value={meQuery.data.kycIdNumber}
                    editable={false}
                    selectTextOnFocus={false}
                  />
                </FormField>
              ) : null}

              <FormField label="Tên đối tác / Đội bay *" error={errors.displayName?.message}>
                <Controller
                  control={control}
                  name="displayName"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="Ví dụ: Đội bay Nông nghiệp Mekong"
                      placeholderTextColor="#9CA3AF"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField label="Số điện thoại liên hệ *" error={errors.contactPhone?.message}>
                <Controller
                  control={control}
                  name="contactPhone"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="0901234567"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="phone-pad"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField
                label={idCardBirthDate ? 'Ngày sinh theo CCCD' : 'Ngày sinh (đủ 18 tuổi) *'}
                error={errors.dateOfBirth?.message}
              >
                {idCardBirthDate ? (
                  <TextInput
                    style={[styles.input, { backgroundColor: '#F3F4F6', color: '#4B5563' }]}
                    value={formatIsoDateVN(idCardBirthDate)}
                    editable={false}
                    selectTextOnFocus={false}
                  />
                ) : (
                <Controller
                  control={control}
                  name="dateOfBirth"
                  render={({ field: { onChange, value } }) => (
                    <DatePickerField
                      value={value}
                      onChange={onChange}
                      placeholder="Chọn ngày sinh"
                      maximumDate={today}
                      modalTitle="Chọn ngày sinh"
                    />
                  )}
                />
                )}
                {idCardBirthDate ? null : (
                  <Text style={styles.optionalSubtitle}>
                    Chưa đọc được ngày sinh trên CCCD. Quản trị viên sẽ so với ảnh CCCD của bạn.
                  </Text>
                )}
              </FormField>
            </View>

            {/* Nhóm 2: Giấy phép điều khiển UAV */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>2. Giấy phép điều khiển bay</Text>
              <PaperUpdateNotice
                name="Giấy phép điều khiển"
                profileApproved={existing?.verificationStatus === 'APPROVED'}
                inUse={existing?.license}
                update={existing?.licenseUpdate}
              />

              <FormField label="Số giấy phép điều khiển *" error={errors.licenseNo?.message}>
                <Controller
                  control={control}
                  name="licenseNo"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="UAV-VN-2026-00123"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="characters"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField label="Hạng giấy phép *" error={errors.licenseClass?.message}>
                <View style={styles.chipRow}>
                  {(
                    [
                      {
                        value: 'EQUIPMENT_CONTROL' as LicenseClass,
                        title: 'Hạng thiết bị (≥ 2 kg)',
                        sub: 'Phù hợp máy bay phun nông nghiệp',
                      },
                      {
                        value: 'BASIC_UNDER_2KG' as LicenseClass,
                        title: 'Hạng cơ bản (< 2 kg)',
                        sub: 'Chỉ dùng cho máy bay nhỏ dưới 2 kg',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = selectedClass === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setValue('licenseClass', opt.value, { shouldValidate: true })}
                        style={[styles.classChip, active && styles.classChipActive]}
                      >
                        <Text style={[styles.classChipTitle, active && styles.classChipTitleActive]}>
                          {opt.title}
                        </Text>
                        <Text style={styles.classChipSub}>{opt.sub}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </FormField>

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FormField label="Ngày cấp" error={errors.licenseIssuedDate?.message}>
                    <Controller
                      control={control}
                      name="licenseIssuedDate"
                      render={({ field: { onChange, value } }) => (
                        <DatePickerField
                          value={value ?? ''}
                          onChange={onChange}
                          placeholder="Chọn ngày cấp"
                          maximumDate={today}
                          allowClear
                          modalTitle="Chọn ngày cấp"
                        />
                      )}
                    />
                  </FormField>
                </View>

                <View style={styles.col}>
                  <FormField label="Ngày hết hạn *" error={errors.licenseExpiryDate?.message}>
                    <Controller
                      control={control}
                      name="licenseExpiryDate"
                      render={({ field: { onChange, value } }) => (
                        <DatePickerField
                          value={value}
                          onChange={onChange}
                          placeholder="Chọn ngày hết hạn"
                          minimumDate={today}
                          modalTitle="Chọn ngày hết hạn"
                        />
                      )}
                    />
                  </FormField>
                </View>
              </View>

              <FormField label="Cơ quan cấp" error={errors.issuingAuthority?.message}>
                <Controller
                  control={control}
                  name="issuingAuthority"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="Cục Tác chiến"
                      placeholderTextColor="#9CA3AF"
                      value={value ?? ''}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Ảnh giấy phép điều khiển *"
                error={errors.licenseStorageKey?.message}
              >
                <View style={styles.uploadBox}>
                  <View style={styles.uploadStatusRow}>
                    <Ionicons
                      name={licenseKey ? 'checkmark-circle' : 'document-attach-outline'}
                      size={20}
                      color={licenseKey ? AgriColors.primary : UI.color.textSubtle}
                    />
                    <Text style={styles.uploadStatusText} numberOfLines={1}>
                      {licenseKey ? 'Đã đính kèm ảnh giấy phép' : 'Chưa tải ảnh giấy phép'}
                    </Text>
                  </View>

                  <View style={styles.uploadActions}>
                    <Pressable
                      disabled={uploadingLicense}
                      onPress={() => void handleUploadLicense('camera')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="camera-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Chụp ảnh</Text>
                    </Pressable>

                    <Pressable
                      disabled={uploadingLicense}
                      onPress={() => void handleUploadLicense('library')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="images-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Thư viện</Text>
                    </Pressable>
                  </View>
                  {uploadingLicense ? (
                    <ActivityIndicator size="small" color={AgriColors.primary} />
                  ) : null}

                  {licensePreviewUri ? (
                    <Pressable
                      onPress={() => setPreviewModalVisible(true)}
                      accessibilityRole="button"
                      accessibilityLabel="Xem phóng to ảnh giấy phép điều khiển"
                      style={({ pressed }) => [
                        styles.thumbnailRow,
                        pressed ? styles.thumbnailPressed : null,
                      ]}
                    >
                      <Image
                        source={{ uri: licensePreviewUri }}
                        style={styles.thumbnailImage}
                        resizeMode="cover"
                      />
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
              </FormField>
            </View>

            {/* Nhóm 3: Giấy phép bay (nếu có / tùy chọn) */}
            <View style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>3. Giấy phép bay (nếu có)</Text>
                {flightPermitKey || watch('flightPermitNo') || watch('flightPermitExpiryDate') ? (
                  <Pressable
                    onPress={() => {
                      setValue('flightPermitNo', '', { shouldValidate: true });
                      setValue('flightPermitExpiryDate', '', { shouldValidate: true });
                      setValue('flightPermitStorageKey', '', { shouldValidate: true });
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.clearOptionalText}>Xóa mục này</Text>
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.optionalSubtitle}>
                Không bắt buộc khi mới đăng ký. Nếu đã được cấp giấy phép bay cho khu vực hoạt động, vui lòng đính kèm để quản trị viên đối chiếu nhanh hơn.
              </Text>
              <PaperUpdateNotice
                name="Giấy phép bay"
                profileApproved={existing?.verificationStatus === 'APPROVED'}
                inUse={existing?.flightPermit}
                update={existing?.flightPermitUpdate}
              />

              <FormField label="Số giấy phép bay" error={errors.flightPermitNo?.message}>
                <Controller
                  control={control}
                  name="flightPermitNo"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="Ví dụ: GPB-TC-2026-0045"
                      placeholderTextColor="#9CA3AF"
                      autoCapitalize="characters"
                      value={value ?? ''}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Ngày hết hạn giấy phép bay"
                error={errors.flightPermitExpiryDate?.message}
              >
                <Controller
                  control={control}
                  name="flightPermitExpiryDate"
                  render={({ field: { onChange, value } }) => (
                    <DatePickerField
                      value={value ?? ''}
                      onChange={onChange}
                      placeholder="Chọn ngày hết hạn giấy phép bay"
                      minimumDate={today}
                      allowClear
                      modalTitle="Ngày hết hạn giấy phép bay"
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Ảnh giấy phép bay"
                error={errors.flightPermitStorageKey?.message}
              >
                <View style={styles.uploadBox}>
                  <View style={styles.uploadStatusRow}>
                    <Ionicons
                      name={flightPermitKey ? 'checkmark-circle' : 'document-outline'}
                      size={20}
                      color={flightPermitKey ? AgriColors.primary : UI.color.textSubtle}
                    />
                    <Text style={styles.uploadStatusText} numberOfLines={1}>
                      {flightPermitKey ? 'Đã đính kèm ảnh giấy phép bay' : 'Chưa tải ảnh giấy phép bay'}
                    </Text>
                  </View>

                  <View style={styles.uploadActions}>
                    <Pressable
                      disabled={uploadingPermit}
                      onPress={() => void handleUploadFlightPermit('camera')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="camera-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Chụp ảnh</Text>
                    </Pressable>

                    <Pressable
                      disabled={uploadingPermit}
                      onPress={() => void handleUploadFlightPermit('library')}
                      style={styles.uploadBtn}
                    >
                      <Ionicons name="images-outline" size={17} color={UI.color.text} />
                      <Text style={styles.uploadBtnText}>Thư viện</Text>
                    </Pressable>
                  </View>
                  {uploadingPermit ? (
                    <ActivityIndicator size="small" color={AgriColors.primary} />
                  ) : null}
                </View>
              </FormField>
            </View>

            {/* Nhóm 4: Khu vực phục vụ */}
            <View style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>4. Khu vực phục vụ</Text>
                <Pressable
                  disabled={locatingGps}
                  onPress={() => void handleUseCurrentGps()}
                  style={styles.gpsBtn}
                >
                  {locatingGps ? (
                    <ActivityIndicator size="small" color={AgriColors.primary} />
                  ) : (
                    <Ionicons name="locate-outline" size={16} color={AgriColors.primary} />
                  )}
                  <Text style={styles.gpsBtnText}>Lấy vị trí hiện tại</Text>
                </Pressable>
              </View>

              <ServiceAreaMapPicker
                baseLat={baseLatStr.trim().length > 0 && Number.isFinite(Number(baseLatStr)) ? Number(baseLatStr) : null}
                baseLng={baseLngStr.trim().length > 0 && Number.isFinite(Number(baseLngStr)) ? Number(baseLngStr) : null}
                radiusKm={radiusStr.trim().length > 0 && Number.isFinite(Number(radiusStr)) ? Number(radiusStr) : null}
                geojson={serviceAreaGeojson || null}
                onChangeArea={({ baseLat, baseLng, geojson }) => {
                  setValue('baseLat', baseLat.toFixed(6), { shouldValidate: true });
                  setValue('baseLng', baseLng.toFixed(6), { shouldValidate: true });
                  setValue('serviceAreaGeojson', geojson ?? '', { shouldValidate: true });
                  void reverseFillLocationText(baseLat, baseLng, false);
                }}
              />

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <FormField label="Vĩ độ tâm *" error={errors.baseLat?.message}>
                    <Controller
                      control={control}
                      name="baseLat"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="Chọn từ Bản đồ / GPS"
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
                  <FormField label="Kinh độ tâm *" error={errors.baseLng?.message}>
                    <Controller
                      control={control}
                      name="baseLng"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          style={styles.input}
                          placeholder="Chọn từ Bản đồ / GPS"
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

              <FormField label="Bán kính phục vụ (km) *" error={errors.serviceRadiusKm?.message}>
                <Controller
                  control={control}
                  name="serviceRadiusKm"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="Nhập bán kính (ví dụ: 20)"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="decimal-pad"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField label="Tỉnh / Thành phố" error={errors.province?.message}>
                <Controller
                  control={control}
                  name="province"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="Tự động điền theo GPS hoặc tự nhập"
                      placeholderTextColor="#9CA3AF"
                      value={value ?? ''}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>

              <FormField label="Địa chỉ chi tiết" error={errors.addressText?.message}>
                <Controller
                  control={control}
                  name="addressText"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      style={styles.input}
                      placeholder="Xã / Huyện / Điểm tập kết thiết bị"
                      placeholderTextColor="#9CA3AF"
                      value={value ?? ''}
                      onBlur={onBlur}
                      onChangeText={onChange}
                    />
                  )}
                />
              </FormField>
            </View>

            <Pressable
              disabled={submitMutation.isPending || uploadingLicense || uploadingPermit}
              onPress={() => void handleSubmit((vals) => submitMutation.mutate(vals))()}
              style={({ pressed }) => [
                styles.submitBtn,
                (submitMutation.isPending || uploadingLicense || uploadingPermit) && styles.submitBtnDisabled,
                pressed && styles.submitBtnPressed,
              ]}
            >
              {submitMutation.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {isRegistered ? 'Cập nhật' : 'Gửi hồ sơ Trở thành đối tác'}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ImagePreviewModal
        visible={previewModalVisible}
        uri={licensePreviewUri}
        title="Ảnh giấy phép điều khiển"
        onClose={() => setPreviewModalVisible(false)}
      />
    </SafeAreaView>
  );
}

function pendingOr<T extends { reviewStatus: string }>(update: T | null | undefined, inUse: T | null): T | null {
  return update?.reviewStatus === 'PENDING' ? update : inUse;
}

/** Giấy mới đang chờ duyệt hoặc vừa bị từ chối, kèm giấy cũ vẫn đang dùng (bước 14.2 và 14.5). */
function PaperUpdateNotice({
  name,
  profileApproved,
  inUse,
  update,
}: {
  name: string;
  profileApproved: boolean;
  inUse?: LicenseInfoResponse | FlightPermitInfoResponse | null;
  update?: LicenseInfoResponse | FlightPermitInfoResponse | null;
}) {
  // Giấy nộp lần đầu chưa có giấy cũ: chỉ báo chờ duyệt hoặc lý do từ chối.
  const firstPaper = inUse?.reviewStatus === 'PENDING' || inUse?.reviewStatus === 'REJECTED';
  const paper = update ?? (firstPaper ? inUse : null);
  if (!profileApproved || !inUse || !paper) return null;
  const rejected = paper.reviewStatus === 'REJECTED';
  const inUseText = firstPaper
    ? null
    : inUse.expired
    ? `Giấy cũ số ${inUse.documentNo} đã hết hạn.`
    : `Giấy cũ số ${inUse.documentNo} vẫn dùng đến ${formatIsoDateVN(inUse.expiryDate)}.`;
  return (
    <View style={rejected ? styles.rejectedBanner : styles.warningBanner}>
      <Ionicons
        name={rejected ? 'alert-circle' : 'time-outline'}
        size={20}
        color={rejected ? UI.color.danger : UI.color.warning}
      />
      <View style={styles.bannerTextWrap}>
        <Text style={rejected ? styles.rejectedTitle : styles.pendingTitle}>
          {`${name}${firstPaper ? '' : ' mới'} ${rejected ? 'bị từ chối' : 'đang chờ duyệt'}`}
        </Text>
        {rejected ? <Text style={styles.rejectedBody}>Lý do: {paper.reviewNote}</Text> : null}
        {inUseText ? (
          <Text style={rejected ? styles.rejectedBody : styles.warningBody}>{inUseText}</Text>
        ) : null}
      </View>
    </View>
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
  guardLoadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: UI.color.warningSoft,
    borderWidth: 1,
    borderColor: '#FCD34D',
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
  pendingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  warningBody: {
    fontSize: 12,
    color: '#92400E',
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
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  optionalSubtitle: {
    fontSize: 12,
    color: UI.color.textSubtle,
    lineHeight: 17,
  },
  clearOptionalText: {
    fontSize: 12,
    fontWeight: '600',
    color: UI.color.danger,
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
  chipRow: {
    gap: 8,
  },
  classChip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    padding: 12,
    gap: 2,
  },
  classChipActive: {
    borderColor: '#2DD4BF',
    backgroundColor: '#F0FDFA',
  },
  classChipTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  classChipTitleActive: {
    color: AgriColors.primaryDark,
  },
  classChipSub: {
    fontSize: 12,
    color: UI.color.textSubtle,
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
  thumbnailRow: {
    marginTop: 2,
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
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  gpsBtnText: {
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
});
