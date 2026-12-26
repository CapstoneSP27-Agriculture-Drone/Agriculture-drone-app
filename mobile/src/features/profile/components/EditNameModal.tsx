import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button, HelperText, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';

import { extractApiErrorMessage } from '../../../api/partner';
import { updateMyProfile, type UserResponse } from '../../../api/user';
import { AgriColors } from '../../../constants/theme';
import { FontFamilies } from '../../../constants/typography';

interface EditNameModalProps {
  visible: boolean;
  initialName: string;
  me?: UserResponse | null;
  onDismiss: () => void;
}

export function EditNameModal({
  visible,
  initialName,
  me,
  onDismiss,
}: EditNameModalProps) {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState(initialName);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setFullName(initialName);
      setValidationError(null);
    }
  }, [visible, initialName]);

  const mutation = useMutation({
    mutationFn: (trimmedName: string) =>
      updateMyProfile({
        fullName: trimmedName,
        phone: me?.phone ?? undefined,
        email: me?.email ?? undefined,
        avatarUrl: me?.avatarUrl ?? undefined,
        province: me?.province ?? undefined,
        addressText: me?.addressText ?? undefined,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['user-me'], updated);
      Toast.show({
        type: 'success',
        text1: 'Đã cập nhật hồ sơ',
        text2: `Tên hiển thị: ${updated.fullName ?? fullName.trim()}`,
      });
      onDismiss();
    },
    onError: (error) => {
      Toast.show({
        type: 'error',
        text1: 'Không thể cập nhật tên',
        text2: extractApiErrorMessage(error, 'Vui lòng thử lại sau.'),
      });
    },
  });

  const handleSave = () => {
    const trimmed = fullName.trim();
    if (!trimmed) {
      setValidationError('Vui lòng nhập họ và tên.');
      return;
    }
    if (trimmed.length > 100) {
      setValidationError('Họ và tên không được vượt quá 100 ký tự.');
      return;
    }
    setValidationError(null);
    mutation.mutate(trimmed);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.backdropDismiss} onPress={onDismiss} />
        <View style={styles.sheet}>
          <Text style={styles.title}>Chỉnh sửa họ và tên</Text>
          <Text style={styles.subtitle}>
            Tên này sẽ hiển thị trên hồ sơ và các đơn dịch vụ của bạn.
          </Text>

          <TextInput
            value={fullName}
            onChangeText={(text) => {
              setFullName(text);
              if (validationError) setValidationError(null);
            }}
            placeholder="Nhập họ và tên"
            placeholderTextColor="#9CA3AF"
            maxLength={100}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={handleSave}
            style={[
              styles.input,
              validationError ? styles.inputError : null,
            ]}
          />

          {validationError ? (
            <HelperText type="error" visible style={styles.errorText}>
              {validationError}
            </HelperText>
          ) : null}

          <View style={styles.actions}>
            <Button
              mode="text"
              textColor="#4B5563"
              onPress={onDismiss}
              disabled={mutation.isPending}
              style={styles.actionBtn}
            >
              Hủy
            </Button>
            <Button
              mode="contained"
              buttonColor={AgriColors.primary}
              textColor="#FFFFFF"
              loading={mutation.isPending}
              disabled={mutation.isPending}
              onPress={handleSave}
              style={styles.actionBtn}
            >
              Lưu thay đổi
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  backdropDismiss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
  title: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    lineHeight: 24,
    color: '#111827',
  },
  subtitle: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
    color: '#6B7280',
    marginTop: 4,
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 15,
    color: '#111827',
    backgroundColor: '#F9FAFB',
  },
  inputError: {
    borderColor: AgriColors.danger,
  },
  errorText: {
    paddingHorizontal: 0,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 16,
  },
  actionBtn: {
    borderRadius: 10,
  },
});
