import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from 'react-native-paper';

import type { BoundaryCheckApiResponse } from '../../api/garden';
import {
  formatAreaForInput,
  isValidDeclaredArea,
  parseAreaInput,
} from '../../features/garden/geoUtils';
import { UI } from '../../ui/tokens';

interface GardenAreaModalProps {
  visible: boolean;
  /** Diện tích app tự đo từ ranh vừa chấm */
  measuredAreaHa: number;
  /** Diện tích điền sẵn trong ô nhập */
  suggestedAreaHa: number;
  /** Đang chờ máy chủ kiểm tra ranh */
  checking: boolean;
  /** Kết quả cần khách xử lý: chạm vùng cấm, chồng vườn hoặc lệch diện tích */
  result: BoundaryCheckApiResponse | null;
  /** Không gọi được máy chủ */
  error: string | null;
  onRedraw: () => void;
  onEditArea: () => void;
  onConfirm: (declaredAreaHa: number) => void;
  onContinue: (declaredAreaHa: number) => void;
}

/** BPMN M_Thêm Vườn, bước 3.1 đến 3.5: gợi ý diện tích, khách xác nhận, báo kết quả kiểm tra ranh. */
export function GardenAreaModal({
  visible,
  measuredAreaHa,
  suggestedAreaHa,
  checking,
  result,
  error,
  onRedraw,
  onEditArea,
  onConfirm,
  onContinue,
}: GardenAreaModalProps) {
  const [areaText, setAreaText] = useState('');
  const [showError, setShowError] = useState(false);

  useEffect(() => {
    if (visible) {
      setAreaText(formatAreaForInput(suggestedAreaHa));
      setShowError(false);
    }
  }, [visible, suggestedAreaHa]);

  const declaredAreaHa = parseAreaInput(areaText);
  const issues = result?.issues ?? [];
  const blocked = issues.length > 0;

  const handleConfirm = () => {
    if (checking) return;
    if (!isValidDeclaredArea(declaredAreaHa)) {
      setShowError(true);
      return;
    }
    onConfirm(declaredAreaHa);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRedraw}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.sheet}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
        >
          {blocked ? (
            <>
              <Text style={styles.title}>Cần vẽ lại ranh</Text>
              {issues.map((issue) => (
                <View key={issue.message} style={[styles.notice, styles.noticeDanger]}>
                  <Ionicons name="close-circle-outline" size={18} color={UI.color.dangerText} />
                  <Text style={[styles.noticeText, { color: UI.color.dangerText }]}>
                    {issue.message}
                  </Text>
                </View>
              ))}
              <View style={styles.actions}>
                <Button
                  mode="contained"
                  buttonColor={UI.color.primary}
                  textColor="#FFFFFF"
                  onPress={onRedraw}
                >
                  Vẽ lại ranh
                </Button>
              </View>
            </>
          ) : result ? (
            <>
              <Text style={styles.title}>Diện tích lệch nhiều so với ranh</Text>
              <View style={[styles.notice, styles.noticeWarning]}>
                <Ionicons name="warning-outline" size={18} color="#B45309" />
                <Text style={[styles.noticeText, { color: '#92400E' }]}>
                  Bạn khai {formatAreaForInput(declaredAreaHa)} ha, ranh đo được{' '}
                  {formatAreaForInput(result.measuredAreaHa)} ha, lệch{' '}
                  {Math.round(result.areaMismatchRatio * 100)}%. Bạn vẫn đi tiếp được, quản lý sẽ
                  xem kỹ diện tích khi duyệt.
                </Text>
              </View>
              <View style={styles.actions}>
                <Button mode="text" textColor={UI.color.textMuted} onPress={onEditArea}>
                  Sửa diện tích
                </Button>
                <Button
                  mode="contained"
                  buttonColor={UI.color.primary}
                  textColor="#FFFFFF"
                  onPress={() => onContinue(declaredAreaHa)}
                >
                  Đi tiếp
                </Button>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Xác nhận diện tích vườn</Text>
              <Text style={styles.subtitle}>
                App đo từ ranh được {formatAreaForInput(measuredAreaHa)} ha. Giữ nguyên nếu đúng,
                hoặc sửa lại theo thực tế.
              </Text>
              <View style={styles.field}>
                <Text style={styles.label}>Diện tích (ha) *</Text>
                <TextInput
                  value={areaText}
                  onChangeText={(text) => {
                    setAreaText(text.replace(/[^0-9.,]/g, ''));
                    setShowError(false);
                  }}
                  editable={!checking}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Diện tích vườn tính bằng ha"
                  onSubmitEditing={handleConfirm}
                  style={[styles.input, showError && styles.inputError]}
                />
                {showError ? (
                  <Text style={styles.errorText}>Nhập diện tích từ 0,001 đến 5.000 ha.</Text>
                ) : null}
                {error ? <Text style={styles.errorText}>{error}</Text> : null}
              </View>
              <View style={styles.actions}>
                <Button mode="text" textColor={UI.color.textMuted} onPress={onRedraw}>
                  Chỉnh ranh
                </Button>
                <Button
                  mode="contained"
                  buttonColor={UI.color.primary}
                  textColor="#FFFFFF"
                  loading={checking}
                  disabled={checking}
                  onPress={handleConfirm}
                >
                  {checking ? 'Đang kiểm tra ranh' : 'Xác nhận'}
                </Button>
              </View>
            </>
          )}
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
  notice: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    padding: 12,
    borderRadius: UI.radius.md,
  },
  noticeDanger: {
    backgroundColor: '#FEE2E2',
  },
  noticeWarning: {
    backgroundColor: '#FEF3C7',
  },
  noticeText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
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
    lineHeight: 17,
    color: UI.color.dangerText,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
  },
});
