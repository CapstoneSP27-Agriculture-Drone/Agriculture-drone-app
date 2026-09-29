/**
 * Man nhap OTP.
 * Port tu AuthOtpScreen.tsx (web).
 * Doi: input[maxlength] -> 6 o TextInput rieng biet; document.querySelector -> ref array.
 */
import { useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  SafeAreaView, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useAuth } from '../../stores/AuthContext';
import { EntryDestination } from '../../stores/AuthContext';
import { ApiError } from '../../api/client';

const OTP_LENGTH = 6;

export default function OtpScreen() {
  const { phone, dest } = useLocalSearchParams<{ phone: string; dest: EntryDestination }>();
  const { handleVerify, pendingOtp, handlePhoneSubmit, setPendingOtp } = useAuth();

  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const inputRefs = useRef<(TextInput | null)[]>([]);

  const code = digits.join('');
  const isComplete = code.length === OTP_LENGTH;

  const handleChange = (text: string, index: number) => {
    const digit = text.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = digit;
    setDigits(next);
    if (digit && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = async () => {
    if (!isComplete || !pendingOtp) return;
    setLoading(true);
    try {
      await handleVerify(pendingOtp.otpId, code, dest ?? 'customer');
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Ma OTP khong dung.';
      Toast.show({ type: 'error', text1: 'Xac minh that bai', text2: msg });
      setDigits(Array(OTP_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!phone) return;
    setResendLoading(true);
    try {
      const result = await handlePhoneSubmit(phone);
      setPendingOtp(result);
      if (result.devCode) {
        Toast.show({ type: 'info', text1: 'Da gui lai OTP', text2: `Dev code: ${result.devCode}`, visibilityTime: 8000 });
      } else {
        Toast.show({ type: 'success', text1: 'Da gui lai OTP', text2: `Kiem tra SMS so ${phone}` });
      }
      setDigits(Array(OTP_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
    } catch (e) {
      Toast.show({ type: 'error', text1: 'Loi', text2: 'Khong gui lai duoc OTP.' });
    } finally {
      setResendLoading(false);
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
            <Text style={styles.title}>Nhap ma xac minh</Text>
            <Text style={styles.sub}>
              Ma OTP da duoc gui den {'\n'}
              <Text style={styles.phone}>{phone}</Text>
            </Text>

            {/* 6 o nhap OTP rieng biet */}
            <View style={styles.otpRow}>
              {Array(OTP_LENGTH).fill(0).map((_, i) => (
                <TextInput
                  key={i}
                  ref={(r) => { inputRefs.current[i] = r; }}
                  style={[styles.otpBox, digits[i] ? styles.otpBoxFilled : null]}
                  value={digits[i]}
                  onChangeText={(t) => handleChange(t, i)}
                  onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, i)}
                  keyboardType="number-pad"
                  maxLength={1}
                  selectTextOnFocus
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  autoFocus={i === 0}
                />
              ))}
            </View>

            <TouchableOpacity
              style={[styles.btn, (!isComplete || loading) && styles.btnDisabled]}
              onPress={handleSubmit}
              disabled={!isComplete || loading}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color="#FFFFFF" />
                : <Text style={styles.btnText}>Xac minh</Text>
              }
            </TouchableOpacity>

            <TouchableOpacity style={styles.resendBtn} onPress={handleResend} disabled={resendLoading}>
              {resendLoading
                ? <ActivityIndicator color="#1565C0" size="small" />
                : <Text style={styles.resendText}>Khong nhan duoc ma? Gui lai OTP</Text>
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
  form: { flex: 1, justifyContent: 'center', gap: 16 },
  title: { fontSize: 26, fontWeight: '800', color: '#212121' },
  sub: { fontSize: 14, color: '#757575', lineHeight: 22 },
  phone: { color: '#1565C0', fontWeight: '600' },
  otpRow: { flexDirection: 'row', gap: 10, justifyContent: 'center', marginVertical: 8 },
  otpBox: {
    width: 48, height: 56,
    borderWidth: 1.5, borderColor: '#E0E0E0', borderRadius: 10,
    textAlign: 'center', fontSize: 22, fontWeight: '700', color: '#212121',
    backgroundColor: '#F5F5F5',
  },
  otpBoxFilled: { borderColor: '#1565C0', backgroundColor: '#E3F2FD' },
  btn: {
    height: 52, backgroundColor: '#1565C0', borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#1565C0', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 8, elevation: 4,
  },
  btnDisabled: { backgroundColor: '#BDBDBD', shadowOpacity: 0, elevation: 0 },
  btnText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  resendBtn: { alignItems: 'center', paddingVertical: 8 },
  resendText: { fontSize: 14, color: '#1565C0', fontWeight: '500' },
});
