import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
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
import { Button } from 'react-native-paper';

import type { GardenAddress } from '../../features/garden/types';
import { UI } from '../../ui/tokens';

interface GardenAddressModalProps {
  visible: boolean;
  /** Đang tìm vị trí theo địa chỉ vừa nhập */
  locating: boolean;
  onCancel: () => void;
  onSubmit: (address: GardenAddress) => void;
}

const EMPTY_ADDRESS: GardenAddress = { province: '', commune: '', hamlet: '' };

const FIELDS: {
  key: keyof GardenAddress;
  label: string;
  placeholder: string;
  error: string;
}[] = [
  {
    key: 'province',
    label: 'Tỉnh / Thành phố *',
    placeholder: 'Ví dụ: Đồng Tháp',
    error: 'Vui lòng nhập tỉnh hoặc thành phố.',
  },
  {
    key: 'commune',
    label: 'Xã / Phường *',
    placeholder: 'Ví dụ: Xã Tháp Mười',
    error: 'Vui lòng nhập xã hoặc phường.',
  },
  {
    key: 'hamlet',
    label: 'Ấp / Thôn / Khu phố *',
    placeholder: 'Ví dụ: Ấp 1',
    error: 'Vui lòng nhập ấp, thôn hoặc khu phố.',
  },
];

/** BPMN M_Thêm Vườn, bước 2: nhập địa chỉ vườn trước khi mở bản đồ vẽ ranh. */
export function GardenAddressModal({
  visible,
  locating,
  onCancel,
  onSubmit,
}: GardenAddressModalProps) {
  const [address, setAddress] = useState<GardenAddress>(EMPTY_ADDRESS);
  const [showErrors, setShowErrors] = useState(false);
  const inputRefs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);

  useEffect(() => {
    if (visible) {
      setAddress(EMPTY_ADDRESS);
      setShowErrors(false);
    }
  }, [visible]);

  const handleSubmit = () => {
    if (locating) return;
    const cleaned: GardenAddress = {
      province: address.province.trim(),
      commune: address.commune.trim(),
      hamlet: address.hamlet.trim(),
    };
    if (!cleaned.province || !cleaned.commune || !cleaned.hamlet) {
      setShowErrors(true);
      return;
    }
    onSubmit(cleaned);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.sheet}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>Vườn của bạn ở đâu?</Text>
          <Text style={styles.subtitle}>
            Nhập địa chỉ để bản đồ tới đúng khu vực, sau đó bạn chấm ranh vườn.
          </Text>

          {FIELDS.map((field, index) => {
            const hasError = showErrors && !address[field.key].trim();
            const isLast = index === FIELDS.length - 1;
            return (
              <View key={field.key} style={styles.field}>
                <Text style={styles.label}>{field.label}</Text>
                <TextInput
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  value={address[field.key]}
                  onChangeText={(text) => setAddress((prev) => ({ ...prev, [field.key]: text }))}
                  editable={!locating}
                  placeholder={field.placeholder}
                  placeholderTextColor={UI.color.textSubtle}
                  accessibilityLabel={field.label}
                  maxLength={100}
                  autoFocus={index === 0}
                  returnKeyType={isLast ? 'done' : 'next'}
                  submitBehavior={isLast ? 'blurAndSubmit' : 'submit'}
                  onSubmitEditing={() => {
                    if (isLast) handleSubmit();
                    else inputRefs.current[index + 1]?.focus();
                  }}
                  style={[styles.input, hasError && styles.inputError]}
                />
                {hasError ? <Text style={styles.errorText}>{field.error}</Text> : null}
              </View>
            );
          })}

          <View style={styles.actions}>
            <Button mode="text" textColor={UI.color.textMuted} onPress={onCancel}>
              Hủy
            </Button>
            <Button
              mode="contained"
              buttonColor={UI.color.primary}
              textColor="#FFFFFF"
              loading={locating}
              disabled={locating}
              onPress={handleSubmit}
            >
              {locating ? 'Đang tìm vị trí' : 'Tiếp tục'}
            </Button>
          </View>
        </ScrollView>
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
    paddingVertical: 24,
  },
  sheet: {
    flexGrow: 0,
    backgroundColor: UI.color.surface,
    borderRadius: 18,
  },
  sheetContent: {
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: UI.color.text,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: UI.color.textMuted,
  },
  field: {
    marginTop: 14,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: UI.color.text,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: UI.color.border,
    borderRadius: UI.radius.md,
    paddingHorizontal: 14,
    fontSize: 15,
    color: UI.color.text,
    backgroundColor: UI.color.surface,
  },
  inputError: {
    borderColor: UI.color.danger,
  },
  errorText: {
    fontSize: 12,
    color: UI.color.dangerText,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 20,
  },
});
