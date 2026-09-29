/**
 * Man nhap so dien thoai.
 * Port tu AuthPhoneScreen.tsx (web).
 * Doi: input -> TextInput; window.alert -> Alert; className -> StyleSheet.
 */
import { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  SafeAreaView, ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useAuth } from '../../stores/AuthContext';
import { EntryDestination } from '../../stores/AuthContext';
import { ApiError } from '../../api/client';

export default function PhoneScreen() {
  const { dest } = useLocalSearchParams<{ dest: EntryDestination }>();
  const { handlePhoneSubmit, setPendingOtp } = useAuth();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const isValid = /^(0[3-9]\d{8})$/.test(phone.replace(/\s/g, ''));

  const handleSubmit = async () => {
    if (!isValid) return;
    setLoading(true);
    try {
      const result = await handlePhoneSubmit(phone.replace(/\s/g, ''));
      setPendingOtp(result);
      // Hien devCode neu co (moi truong dev, chua co SMS)
      if (result.devCode) {
        Toast.show({ type: 'info', text1: 'Dev mode', text2: `Ma OTP: ${result.devCode}`, visibilityTime: 8000 });
      }
      router.push({ pathname: '/(auth)/otp', params: { phone: phone.replace(/\s/g, ''), dest: dest ?? 'customer' } });
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Khong gui duoc OTP, thu lai sau.';
      Toast.show({ type: 'error', text1: 'Loi', text2: msg });
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.kav}>
        <View style={styles.container}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backText}>← Quay lai</Text>
          </TouchableOpacity>

          <View style={styles.form}>
            <Text style={styles.title}>Nhap so dien thoai</Text>
            <Text style={styles.sub}>Fix&Go se gui ma OTP de xac minh</Text>

            <TextInput
              style={[styles.input, !isValid && phone.length > 0 && styles.inputError]}
              placeholder="VD: 0901 234 567"
              placeholderTextColor="#9E9E9E"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              maxLength={11}
              autoFocus
            />
            {phone.length > 0 && !isValid && (
              <Text style={styles.errorText}>So dien thoai khong hop le (10 chu so, bat dau bang 0)</Text>
            )}

            <TouchableOpacity
              style={[styles.btn, (!isValid || loading) && styles.btnDisabled]}
              onPress={handleSubmit}
              disabled={!isValid || loading}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color="#FFFFFF" />
                : <Text style={styles.btnText}>Nhan ma OTP</Text>
              }
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  kav: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 24 },
  backBtn: { marginTop: 16, paddingVertical: 8, alignSelf: 'flex-start' },
  backText: { fontSize: 15, color: '#1565C0' },
  form: { flex: 1, justifyContent: 'center', gap: 12 },
  title: { fontSize: 26, fontWeight: '800', color: '#212121', marginBottom: 4 },
  sub: { fontSize: 14, color: '#757575', marginBottom: 8 },
  input: {
    height: 52,
    borderWidth: 1.5,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 17,
    color: '#212121',
    backgroundColor: '#F5F5F5',
  },
  inputError: { borderColor: '#E53935' },
  errorText: { fontSize: 12, color: '#E53935', marginTop: -6 },
  btn: {
    height: 52,
    backgroundColor: '#1565C0',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#1565C0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  btnDisabled: { backgroundColor: '#BDBDBD', shadowOpacity: 0, elevation: 0 },
  btnText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
