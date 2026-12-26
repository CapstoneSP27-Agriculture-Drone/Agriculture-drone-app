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

import { extractApiErrorMessage } from '../api/partner';
import { fetchMyUser, updateMyProfile } from '../api/user';
import { AgriColors } from '../constants/theme';
import { useAuth } from '../features/auth/AuthProvider';
import { pickAndUploadPublicPhoto, type PickSource } from '../features/partner/imagePickerUpload';
import {
  formatPhoneForDisplay,
  updateProfileSchema,
  type UpdateProfileFormValues,
} from '../features/profile/schema';
import { UI } from '../ui/tokens';

const SUGGESTED_PROVINCES = [
  'Cần Thơ',
  'An Giang',
  'Đồng Tháp',
  'Kiên Giang',
  'Long An',
  'Sóc Trăng',
] as const;

function getInitials(name?: string | null, fallback?: string | null): string {
  const src = (name || fallback || 'ND').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

export default function ProfileEditScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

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
  } = useForm<UpdateProfileFormValues>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      email: user?.email ?? '',
      avatarUrl: '',
      province: '',
      addressText: '',
    },
  });

  useEffect(() => {
    if (!me) return;
    reset({
      fullName: me.fullName ?? '',
      phone: formatPhoneForDisplay(me.phone),
      email: me.email ?? user?.email ?? '',
      avatarUrl: me.avatarUrl ?? '',
      province: me.province ?? '',
      addressText: me.addressText ?? '',
    });
  }, [me, user?.email, reset]);

  const saveMutation = useMutation({
    mutationFn: (values: UpdateProfileFormValues) =>
      updateMyProfile({
        fullName: values.fullName.trim(),
        phone: values.phone.trim(),
        email: values.email.trim(),
        avatarUrl: values.avatarUrl.trim(),
        province: values.province.trim() || null,
        addressText: values.addressText.trim() || null,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['user-me'], updated);
      Toast.show({
        type: 'success',
        text1: 'Đã lưu hồ sơ cá nhân',
        text2: 'Thông tin họ tên và liên hệ của bạn đã được cập nhật.',
      });
      router.back();
    },
    onError: (err) => {
      Toast.show({
        type: 'error',
        text1: 'Cập nhật hồ sơ thất bại',
        text2: extractApiErrorMessage(err),
      });
    },
  });

  const handlePickAvatar = async (source: PickSource) => {
    try {
      setUploadingAvatar(true);
      const uploaded = await pickAndUploadPublicPhoto(source);
      if (uploaded) {
        setValue('avatarUrl', uploaded.remoteValue, { shouldValidate: true });
        Toast.show({
          type: 'success',
          text1: 'Đã tải ảnh đại diện',
          text2: 'Bấm "Lưu thông tin hồ sơ" để hoàn tất cập nhật.',
        });
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Không thể tải ảnh đại diện',
        text2: extractApiErrorMessage(err),
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const avatarUrl = watch('avatarUrl');
  const fullNameValue = watch('fullName');
  const selectedProvince = watch('province');
  const loginEmailLocked = Boolean(user?.email);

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
            Cập nhật hồ sơ cá nhân
          </Text>
          <View style={styles.topBarSpacer} />
        </View>

        {meQuery.isLoading && !me ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={AgriColors.primary} />
            <Text style={styles.loadingText}>Đang tải thông tin hồ sơ...</Text>
          </View>
        ) : (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.container}>
              {/* Khối ảnh đại diện */}
              <View style={styles.avatarCard}>
                <View style={styles.avatarCircle}>
                  {avatarUrl ? (
                    <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
                  ) : (
                    <Text style={styles.avatarInitials}>
                      {getInitials(fullNameValue, me?.email ?? user?.email)}
                    </Text>
                  )}
                </View>

                <View style={styles.avatarInfo}>
                  <Text style={styles.avatarTitle}>Ảnh đại diện</Text>
                  <Text style={styles.avatarHint}>
                    Giúp đối tác hoặc nông dân dễ nhận diện khi làm việc
                  </Text>

                  <View style={styles.avatarBtnRow}>
                    <Pressable
                      disabled={uploadingAvatar}
                      onPress={() => void handlePickAvatar('camera')}
                      style={styles.avatarActionBtn}
                    >
                      <Ionicons name="camera-outline" size={15} color={AgriColors.primary} />
                      <Text style={styles.avatarActionText}>Chụp ảnh</Text>
                    </Pressable>

                    <Pressable
                      disabled={uploadingAvatar}
                      onPress={() => void handlePickAvatar('library')}
                      style={styles.avatarActionBtn}
                    >
                      <Ionicons name="images-outline" size={15} color={AgriColors.primary} />
                      <Text style={styles.avatarActionText}>Thư viện</Text>
                    </Pressable>

                    {avatarUrl ? (
                      <Pressable
                        disabled={uploadingAvatar}
                        onPress={() => setValue('avatarUrl', '', { shouldValidate: true })}
                        style={styles.avatarClearBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Xóa ảnh đại diện"
                      >
                        <Ionicons name="trash-outline" size={15} color={UI.color.danger} />
                      </Pressable>
                    ) : null}
                  </View>

                  {uploadingAvatar ? (
                    <View style={styles.uploadingRow}>
                      <ActivityIndicator size="small" color={AgriColors.primary} />
                      <Text style={styles.uploadingText}>Đang tải ảnh lên...</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Khối 1: Họ tên & Liên hệ */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>1. Họ tên & Thông tin liên hệ</Text>

                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>Họ và tên *</Text>
                  <Controller
                    control={control}
                    name="fullName"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        style={[styles.input, errors.fullName ? styles.inputError : null]}
                        placeholder="Ví dụ: Nguyễn Văn An"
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
                  <Text style={styles.fieldLabel}>Số điện thoại liên hệ</Text>
                  <Controller
                    control={control}
                    name="phone"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        style={[styles.input, errors.phone ? styles.inputError : null]}
                        placeholder="Ví dụ: 0901234567"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="phone-pad"
                        value={value}
                        onBlur={onBlur}
                        onChangeText={onChange}
                      />
                    )}
                  />
                  {errors.phone?.message ? (
                    <Text style={styles.fieldError}>{errors.phone.message}</Text>
                  ) : (
                    <Text style={styles.fieldHelper}>
                      Dùng để đối tác hoặc khách hàng liên hệ khi thực hiện lịch bay.
                    </Text>
                  )}
                </View>

                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>Địa chỉ Email</Text>
                  <Controller
                    control={control}
                    name="email"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        style={[
                          styles.input,
                          loginEmailLocked ? styles.inputReadonly : null,
                          errors.email ? styles.inputError : null,
                        ]}
                        placeholder="vidu@email.com"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="email-address"
                        autoCapitalize="none"
                        editable={!loginEmailLocked}
                        value={value}
                        onBlur={onBlur}
                        onChangeText={onChange}
                      />
                    )}
                  />
                  {errors.email?.message ? (
                    <Text style={styles.fieldError}>{errors.email.message}</Text>
                  ) : loginEmailLocked ? (
                    <Text style={styles.fieldHelper}>
                      Email đăng nhập nhận mã xác thực được giữ cố định để bảo vệ tài khoản.
                    </Text>
                  ) : null}
                </View>
              </View>

              {/* Khối 2: Khu vực & Địa chỉ liên hệ */}
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>2. Khu vực & Địa chỉ liên hệ</Text>

                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>Tỉnh / Thành phố</Text>
                  <Controller
                    control={control}
                    name="province"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        style={[styles.input, errors.province ? styles.inputError : null]}
                        placeholder="Ví dụ: Cần Thơ"
                        placeholderTextColor="#9CA3AF"
                        value={value}
                        onBlur={onBlur}
                        onChangeText={onChange}
                      />
                    )}
                  />

                  <View style={styles.chipsWrap}>
                    {SUGGESTED_PROVINCES.map((prov) => {
                      const active = selectedProvince.trim().toLowerCase() === prov.toLowerCase();
                      return (
                        <Pressable
                          key={prov}
                          onPress={() => setValue('province', prov, { shouldValidate: true })}
                          style={[styles.provinceChip, active && styles.provinceChipActive]}
                        >
                          <Text
                            style={[
                              styles.provinceChipText,
                              active && styles.provinceChipTextActive,
                            ]}
                          >
                            {prov}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {errors.province?.message ? (
                    <Text style={styles.fieldError}>{errors.province.message}</Text>
                  ) : null}
                </View>

                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>Địa chỉ chi tiết</Text>
                  <Controller
                    control={control}
                    name="addressText"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        style={[
                          styles.input,
                          styles.multilineInput,
                          errors.addressText ? styles.inputError : null,
                        ]}
                        placeholder="Số nhà, ấp / khóm, xã / phường, quận / huyện..."
                        placeholderTextColor="#9CA3AF"
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                        value={value}
                        onBlur={onBlur}
                        onChangeText={onChange}
                      />
                    )}
                  />
                  {errors.addressText?.message ? (
                    <Text style={styles.fieldError}>{errors.addressText.message}</Text>
                  ) : null}
                </View>
              </View>

              <Pressable
                disabled={saveMutation.isPending || uploadingAvatar}
                onPress={() => void handleSubmit((vals) => saveMutation.mutate(vals))()}
                style={({ pressed }) => [
                  styles.submitBtn,
                  (saveMutation.isPending || uploadingAvatar) && styles.submitBtnDisabled,
                  pressed && styles.submitBtnPressed,
                ]}
              >
                {saveMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>Lưu thông tin hồ sơ</Text>
                  </>
                )}
              </Pressable>
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  topBarSpacer: {
    width: 40,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
    color: UI.color.textMuted,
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
  avatarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    padding: 16,
  },
  avatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F0FDFA',
    borderWidth: 2,
    borderColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F766E',
  },
  avatarInfo: {
    flex: 1,
    gap: 4,
  },
  avatarTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  avatarHint: {
    fontSize: 12,
    color: UI.color.textSubtle,
    lineHeight: 16,
  },
  avatarBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  avatarActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#2DD4BF',
  },
  avatarActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
  },
  avatarClearBtn: {
    minHeight: 34,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  uploadingText: {
    fontSize: 12,
    color: '#0F766E',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    gap: 14,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  fieldWrap: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
  },
  inputReadonly: {
    backgroundColor: '#F3F4F6',
    color: '#4B5563',
  },
  inputError: {
    borderColor: UI.color.danger,
  },
  multilineInput: {
    minHeight: 84,
    paddingTop: 12,
  },
  fieldHelper: {
    fontSize: 12,
    color: UI.color.textSubtle,
    lineHeight: 16,
  },
  fieldError: {
    fontSize: 12,
    color: UI.color.dangerText,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  provinceChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  provinceChipActive: {
    backgroundColor: '#F0FDFA',
    borderColor: '#2DD4BF',
  },
  provinceChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#4B5563',
  },
  provinceChipTextActive: {
    color: '#0F766E',
    fontWeight: '700',
  },
  submitBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: AgriColors.primary,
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
