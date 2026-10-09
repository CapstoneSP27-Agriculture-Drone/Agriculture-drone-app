import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  
  View,
} from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { uploadPhoto } from '../../api/uploads';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';

const customer = AuthPalettes.customer;

export default function AccountInfoScreen() {
  const layout = useResponsiveLayout();
  const { user, updateUserProfile } = useAuth();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(user?.fullName ?? '');
  const [draftEmail, setDraftEmail] = useState(user?.email ?? '');
  const [draftDateOfBirth, setDraftDateOfBirth] = useState(formatDateForDisplay(user?.dateOfBirth));
  const [draftAvatarUri, setDraftAvatarUri] = useState<string | null>(null);
  const [draftAvatarName, setDraftAvatarName] = useState<string | null>(null);
  const [draftAvatarType, setDraftAvatarType] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleHeaderAction = async () => {
    if (saving) return;

    if (!editing) {
      setDraftName(user?.fullName ?? '');
      setDraftEmail(user?.email ?? '');
      setDraftDateOfBirth(formatDateForDisplay(user?.dateOfBirth));
      setDraftAvatarUri(null);
      setDraftAvatarName(null);
      setDraftAvatarType(null);
      setEditing(true);
      return;
    }

    const fullName = draftName.trim();
    const email = draftEmail.trim();
    const dateOfBirth = parseDateOfBirth(draftDateOfBirth);

    if (!fullName) {
      Toast.show({ type: 'error', text1: 'Vui lòng nhập họ và tên.' });
      return;
    }
    if (email && !isValidEmail(email)) {
      Toast.show({ type: 'error', text1: 'Email không đúng định dạng.' });
      return;
    }
    if (draftDateOfBirth.trim() && !dateOfBirth) {
      Toast.show({ type: 'error', text1: 'Ngày sinh phải có dạng dd/mm/yyyy.' });
      return;
    }

    setSaving(true);
    try {
      let avatarUrl = user?.avatarUrl ?? null;
      if (draftAvatarUri) {
        avatarUrl = await uploadPhoto({
          uri: draftAvatarUri,
          name: draftAvatarName ?? `avatar_${Date.now()}.jpg`,
          type: draftAvatarType ?? 'image/jpeg',
        });
      }

      await updateUserProfile({
        fullName,
        email: email || null,
        dateOfBirth,
        avatarUrl,
      });
      setDraftAvatarUri(null);
      setDraftAvatarName(null);
      setDraftAvatarType(null);
      setEditing(false);
      Toast.show({ type: 'success', text1: 'Đã cập nhật thông tin tài khoản.' });
    } catch (error: unknown) {
      Toast.show({
        type: 'error',
        text1: 'Không thể cập nhật tài khoản.',
        text2: error instanceof Error ? error.message : 'Vui lòng thử lại.',
      });
    } finally {
      setSaving(false);
    }
  };

  const pickAvatar = async () => {
    if (!editing || saving) {
      Toast.show({ type: 'info', text1: 'Bấm “Chỉnh sửa” để đổi ảnh đại diện.' });
      return;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Toast.show({ type: 'error', text1: 'Cần quyền truy cập thư viện ảnh.' });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled) return;

    const asset = result.assets[0];
    setDraftAvatarUri(asset.uri);
    setDraftAvatarName(asset.fileName ?? `avatar_${Date.now()}.jpg`);
    setDraftAvatarType(asset.mimeType ?? 'image/jpeg');
  };

  const avatarSource = draftAvatarUri ?? user?.avatarUrl ?? null;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, layout.paddedContentStyle]}
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
            >
              <Ionicons name="arrow-back" size={21} color="#172033" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Thông tin tài khoản</Text>
            <TouchableOpacity
              style={[styles.editAction, editing && styles.editActionActive]}
              onPress={handleHeaderAction}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Lưu thông tin' : 'Chỉnh sửa thông tin'}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons
                  name={editing ? 'checkmark' : 'create-outline'}
                  size={editing ? 23 : 20}
                  color="#FFFFFF"
                />
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.profileHero}>
            <TouchableOpacity
              style={styles.avatarTouchTarget}
              onPress={pickAvatar}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Đổi ảnh đại diện' : 'Ảnh đại diện'}
            >
              <View style={styles.avatar}>
                {avatarSource ? (
                  <Image source={{ uri: avatarSource }} style={styles.avatarImage} contentFit="cover" />
                ) : (
                  <Ionicons name="person" size={46} color={customer.accent} />
                )}
              </View>
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={15} color="#FFFFFF" />
              </View>
            </TouchableOpacity>
            <Text style={styles.profileName}>
              {(editing ? draftName : user?.fullName) || 'Khách hàng Fix&Go'}
            </Text>
            <Text style={styles.profileHint}>
              {editing ? 'Chạm vào ảnh để thay đổi ảnh đại diện' : 'Thông tin cá nhân của bạn'}
            </Text>
          </View>

          <View style={styles.formCard}>
            <View style={styles.field}>
              <View style={styles.fieldHeader}>
                <Text style={styles.label}>Họ và tên</Text>
              </View>
              <TextInput
                value={draftName}
                onChangeText={setDraftName}
                editable={editing}
                placeholder="Nhập họ và tên"
                placeholderTextColor="#98A2B3"
                style={[styles.input, !editing && styles.inputDisabled]}
                maxLength={100}
                returnKeyType="done"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.field}>
              <View style={styles.fieldHeader}>
                <Text style={styles.label}>Số điện thoại</Text>
                <Ionicons name="lock-closed-outline" size={14} color="#98A2B3" />
              </View>
              <View style={[styles.readOnlyField, styles.inputDisabled]}>
                <Text style={styles.readOnlyValue}>{user?.phone ?? 'Chưa cập nhật'}</Text>
              </View>
              <Text style={styles.helperText}>Số điện thoại dùng để đăng nhập và không thể thay đổi.</Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.field}>
              <View style={styles.fieldHeader}>
                <Text style={styles.label}>Email</Text>
              </View>
              <View style={[styles.inputShell, !editing && styles.inputDisabled]}>
                <TextInput
                  value={draftEmail}
                  onChangeText={setDraftEmail}
                  editable={editing}
                  placeholder="Nhập email"
                  placeholderTextColor="#98A2B3"
                  style={styles.inputShellText}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={254}
                />
                {!!draftEmail.trim() && isValidEmail(draftEmail.trim()) && (
                  <Ionicons name="checkmark-circle" size={21} color="#16A34A" />
                )}
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.field}>
              <View style={styles.fieldHeader}>
                <Text style={styles.label}>Ngày sinh</Text>
              </View>
              <TextInput
                value={draftDateOfBirth}
                onChangeText={setDraftDateOfBirth}
                editable={editing}
                placeholder="dd/mm/yyyy"
                placeholderTextColor="#98A2B3"
                style={[styles.input, !editing && styles.inputDisabled]}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                returnKeyType="done"
              />
            </View>
          </View>

          {!editing && (
            <Text style={styles.bottomHint}>Nhấn “Chỉnh sửa” để cập nhật thông tin cá nhân.</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function formatDateForDisplay(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function parseDateOfBirth(value: string): string | null {
  if (!value.trim()) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  const today = new Date();
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date >= new Date(today.getFullYear(), today.getMonth(), today.getDate())
  ) {
    return null;
  }

  return `${year.toString().padStart(4, '0')}-${match[2]}-${match[1]}`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 34, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  headerTitle: { flex: 1, color: '#172033', fontSize: 20, fontWeight: '900' },
  editAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: customer.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editActionActive: { backgroundColor: '#198754' },
  profileHero: { alignItems: 'center', paddingTop: 12, paddingBottom: 4, gap: 6 },
  avatarTouchTarget: { width: 108, height: 108, position: 'relative', alignItems: 'center', justifyContent: 'center' },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#FFF5E9',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#FFE7D0',
  },
  avatarImage: { width: '100%', height: '100%' },
  cameraBadge: {
    position: 'absolute',
    right: 1,
    bottom: 2,
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: '#172033',
    borderWidth: 3,
    borderColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: { color: '#172033', fontSize: 20, fontWeight: '900' },
  profileHint: { color: '#98A2B3', fontSize: 12, textAlign: 'center' },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  field: { paddingVertical: 15, gap: 8 },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#344054', fontSize: 13, fontWeight: '800' },
  input: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    paddingHorizontal: 14,
    color: '#172033',
    fontSize: 15,
    backgroundColor: '#FFFFFF',
  },
  inputDisabled: { backgroundColor: '#F8FAFC', borderColor: '#EEF2F6' },
  inputShell: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  inputShellText: { flex: 1, color: '#172033', fontSize: 15, paddingVertical: 0 },
  readOnlyField: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  readOnlyValue: { color: '#667085', fontSize: 15 },
  helperText: { color: '#98A2B3', fontSize: 11, lineHeight: 16 },
  divider: { height: 1, backgroundColor: '#F1F5F9' },
  bottomHint: { color: '#98A2B3', fontSize: 11, textAlign: 'center' },
});
