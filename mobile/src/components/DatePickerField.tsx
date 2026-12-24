import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AgriColors } from '../constants/theme';

interface DatePickerFieldProps {
  /** ISO date string in YYYY-MM-DD format (or empty string). */
  value?: string | null;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  allowClear?: boolean;
  disabled?: boolean;
  modalTitle?: string;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function parseIsoToLocalDate(raw?: string | null): Date | null {
  const trimmed = raw?.trim();
  if (!trimmed || !ISO_DATE_REGEX.test(trimmed)) {
    return null;
  }
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function formatLocalDateToIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatIsoToDisplay(raw?: string | null): string | null {
  const dt = parseIsoToLocalDate(raw);
  if (!dt) return null;
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

function clampDate(date: Date, min?: Date, max?: Date): Date {
  if (min && date.getTime() < min.getTime()) return min;
  if (max && date.getTime() > max.getTime()) return max;
  return date;
}

export function DatePickerField({
  value,
  onChange,
  placeholder = 'Chọn ngày (DD/MM/YYYY)',
  minimumDate,
  maximumDate,
  allowClear = false,
  disabled = false,
  modalTitle = 'Chọn ngày',
}: DatePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState<Date>(() =>
    clampDate(parseIsoToLocalDate(value) ?? new Date(), minimumDate, maximumDate),
  );

  const displayText = formatIsoToDisplay(value);

  const handleOpen = () => {
    if (disabled) return;
    const initial = clampDate(
      parseIsoToLocalDate(value) ?? new Date(),
      minimumDate,
      maximumDate,
    );
    setIosDraft(initial);
    setOpen(true);
  };

  const handleAndroidChange = (event: DateTimePickerEvent, selected?: Date) => {
    setOpen(false);
    if (event.type === 'set' && selected) {
      onChange(formatLocalDateToIso(selected));
    }
  };

  const handleIosChange = (_event: DateTimePickerEvent, selected?: Date) => {
    if (selected) {
      setIosDraft(selected);
    }
  };

  const handleIosConfirm = () => {
    onChange(formatLocalDateToIso(iosDraft));
    setOpen(false);
  };

  return (
    <>
      <Pressable
        disabled={disabled}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={displayText ? `${modalTitle}: ${displayText}` : placeholder}
        style={({ pressed }) => [
          styles.fieldButton,
          pressed ? styles.fieldPressed : null,
          disabled ? styles.fieldDisabled : null,
        ]}
      >
        <Text
          style={[
            styles.fieldText,
            !displayText ? styles.placeholderText : null,
          ]}
          numberOfLines={1}
        >
          {displayText ?? placeholder}
        </Text>

        <View style={styles.rightIcons}>
          {allowClear && Boolean(displayText) && !disabled ? (
            <Pressable
              hitSlop={8}
              onPress={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Xóa ngày đã chọn"
              style={styles.clearBtn}
            >
              <Ionicons name="close-circle" size={17} color="#9CA3AF" />
            </Pressable>
          ) : null}
          <Ionicons name="calendar-outline" size={18} color="#6B7280" />
        </View>
      </Pressable>

      {/* Android native dialog */}
      {Platform.OS === 'android' && open ? (
        <DateTimePicker
          value={iosDraft}
          mode="date"
          display="default"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={handleAndroidChange}
        />
      ) : null}

      {/* iOS modal with spinner + Cancel/Done toolbar */}
      {Platform.OS === 'ios' ? (
        <Modal
          visible={open}
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={styles.modalDismissArea}
              onPress={() => setOpen(false)}
            />
            <View style={styles.iosSheet}>
              <View style={styles.iosToolbar}>
                <Pressable
                  onPress={() => setOpen(false)}
                  hitSlop={8}
                  style={styles.toolbarAction}
                >
                  <Text style={styles.cancelText}>Hủy</Text>
                </Pressable>
                <Text style={styles.sheetTitle} numberOfLines={1}>
                  {modalTitle}
                </Text>
                <Pressable
                  onPress={handleIosConfirm}
                  hitSlop={8}
                  style={styles.toolbarAction}
                >
                  <Text style={styles.doneText}>Xong</Text>
                </Pressable>
              </View>

              <DateTimePicker
                value={iosDraft}
                mode="date"
                display="spinner"
                locale="vi-VN"
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                onChange={handleIosChange}
                textColor="#111827"
                style={styles.iosPicker}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fieldButton: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldPressed: {
    backgroundColor: '#F3F4F6',
  },
  fieldDisabled: {
    opacity: 0.6,
  },
  fieldText: {
    flex: 1,
    fontSize: 14,
    color: '#111827',
  },
  placeholderText: {
    color: '#9CA3AF',
  },
  rightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  clearBtn: {
    padding: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalDismissArea: {
    flex: 1,
  },
  iosSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingBottom: 24,
  },
  iosToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  toolbarAction: {
    minWidth: 52,
  },
  sheetTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  cancelText: {
    fontSize: 15,
    color: '#6B7280',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '700',
    color: AgriColors.primary,
    textAlign: 'right',
  },
  iosPicker: {
    height: 216,
  },
});
