/**
 * Đăng ký đối tác + xác minh danh tính (KYC) — Native.
 * Không có ô mật khẩu (xác thực bằng OTP, C-06). Ba ảnh giấy tờ được tải lên kho RIÊNG TƯ của backend
 * (POST /uploads/kyc) và chỉ khóa trả về mới gửi kèm hồ sơ (BR06).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { ImageAsset } from '../../api/uploads';
import { registerPartner } from '../../api/partner';
import { AuthPalettes } from '../../constants/theme';
import { DocKey, DocUploadError, UploadedCache, uploadKycSet } from '../../domain/kyc-upload';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';
import { useCatalog } from '../../stores/CatalogContext';
import { KycDocPicker } from '../../components/KycDocPicker';

const palette = AuthPalettes.partner;

export default function PartnerRegisterScreen() {
  const layout = useResponsiveLayout();
  const { user, refreshPartner, refreshAccount, handleLogout } = useAuth();
  const { services } = useCatalog();
  const [name, setName] = useState(user?.fullName ?? '');
  const [shop, setShop] = useState(false);
  const [skills, setSkills] = useState<string[]>([]);
  const [docs, setDocs] = useState<Partial<Record<DocKey, ImageAsset>>>({});
  const [docError, setDocError] = useState<Partial<Record<DocKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const uploaded = useRef<UploadedCache>({});
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const ready = name.trim().length > 1 && !!docs.front && !!docs.back && !!docs.selfie && skills.length > 0;
  const toggleSkill = (id: string) => setSkills((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const pick = (k: DocKey, a: ImageAsset) => {
    setDocs((d) => ({ ...d, [k]: a }));
    setDocError((e) => ({ ...e, [k]: undefined }));
  };

  const submit = async () => {
    if (!ready || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const documents = await uploadKycSet({ front: docs.front!, back: docs.back!, selfie: docs.selfie! }, uploaded.current, setProgress);
      const profile = await registerPartner({
        fullName: name.trim(),
        partnerType: shop ? 'SHOP' : 'INDIVIDUAL',
        shopName: shop ? `Tiệm của ${name.trim()}` : undefined,
        serviceCodes: skills,
        documents,
      });
      Toast.show({ type: 'success', text1: 'Đã gửi hồ sơ KYC', text2: 'Fix&Go duyệt trong vòng 24 giờ.' });
      await refreshPartner();
      await refreshAccount();
      router.replace(profile.partnerType === 'SHOP' ? '/(mechanic)/shop' : '/(mechanic)/dashboard');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Không gửi được hồ sơ.';
      if (e instanceof DocUploadError) setDocError((er) => ({ ...er, [e.doc]: e.message }));
      Toast.show({ type: 'error', text1: 'Gửi hồ sơ KYC thất bại', text2: msg });
      if (mounted.current) {
        setError(msg);
        setSubmitting(false);
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text>
          <Text style={styles.title}>Đăng ký đối tác</Text>
          <Text style={styles.sub}>Khách chỉ tin thợ đã xác minh. Hoàn tất hồ sơ để Fix&Go duyệt trong vòng 24 giờ.</Text>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Thông tin cá nhân</Text>
            <Text style={styles.fieldLabel}>Họ và tên (như trên CCCD)</Text>
            <TextInput value={name} onChangeText={setName} placeholder="Nguyễn Văn A" placeholderTextColor="#98A2B3" style={styles.input} autoCapitalize="words" />
            <View style={styles.row}>
              {[false, true].map((isShop) => (
                <Pressable
                  key={String(isShop)}
                  onPress={() => setShop(isShop)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: shop === isShop }}
                  style={({ pressed }) => [styles.choice, shop === isShop && styles.choiceOn, pressed && styles.pressed]}
                >
                  <Ionicons name={isShop ? 'storefront-outline' : 'person-outline'} size={18} color={shop === isShop ? '#FFFFFF' : '#172033'} />
                  <Text style={[styles.choiceText, shop === isShop && { color: '#FFFFFF' }]}>{isShop ? 'Chủ tiệm' : 'Thợ độc lập'}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Căn cước công dân</Text>
            <Text style={styles.hint}>Chụp rõ nét, đủ 4 góc, không loá sáng.</Text>
            <View style={styles.row}>
              <KycDocPicker label="Mặt trước" hint="Mặt có ảnh và số CCCD" icon="card-outline" value={docs.front ?? null} error={docError.front} onPick={(a) => pick('front', a)} />
              <KycDocPicker label="Mặt sau" hint="Mặt có đặc điểm nhận dạng" icon="swap-horizontal-outline" value={docs.back ?? null} error={docError.back} onPick={(a) => pick('back', a)} />
            </View>
            <KycDocPicker label="Ảnh chân dung" hint="Selfie rõ mặt, không đeo khẩu trang — dùng để đối chiếu CCCD." icon="happy-outline" selfie value={docs.selfie ?? null} error={docError.selfie} onPick={(a) => pick('selfie', a)} />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dịch vụ bạn nhận</Text>
            <View style={styles.chips}>
              {services.map((s) => {
                const on = skills.includes(s.id);
                return (
                  <Pressable key={s.id} onPress={() => toggleSkill(s.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
                    <Text style={[styles.chipText, on && { color: '#FFFFFF' }]}>{on ? '✓ ' : ''}{s.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

          <Pressable
            onPress={() => void submit()}
            disabled={!ready || submitting}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cta, (!ready || submitting) && styles.ctaOff, pressed && styles.pressed]}
          >
            {submitting ? (
              <><ActivityIndicator color="#FFFFFF" /><Text style={styles.ctaText}>{progress < 3 ? `Đang tải ảnh ${Math.min(progress + 1, 3)}/3…` : 'Đang gửi hồ sơ…'}</Text></>
            ) : (
              <><Ionicons name="shield-checkmark-outline" size={20} color="#FFFFFF" /><Text style={styles.ctaText}>Gửi hồ sơ xác minh</Text></>
            )}
          </Pressable>

          <Pressable onPress={() => void handleLogout()} accessibilityRole="button" style={styles.linkBtn}>
            <Text style={styles.link}>Đăng xuất</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingTop: 12, paddingBottom: 28, gap: 14 },
  eyebrow: { color: palette.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  sub: { color: '#667085', fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', padding: 15, gap: 10 },
  cardTitle: { color: '#172033', fontSize: 15, fontWeight: '900' },
  fieldLabel: { color: '#667085', fontSize: 12 },
  hint: { color: '#667085', fontSize: 12, marginTop: -4 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: '#E4E7EC', backgroundColor: '#F8FAFC', paddingHorizontal: 12, color: '#172033', fontSize: 15 },
  row: { flexDirection: 'row', gap: 10 },
  choice: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: '#E4E7EC', backgroundColor: '#F8FAFC', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  choiceOn: { backgroundColor: palette.accent, borderColor: palette.accent },
  choiceText: { color: '#172033', fontSize: 13, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 13, borderRadius: 20, borderWidth: 1, borderColor: '#E4E7EC', backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: palette.accent, borderColor: palette.accent },
  chipText: { color: '#172033', fontSize: 12, fontWeight: '700' },
  error: { color: '#B42318', backgroundColor: '#FEF3F2', borderRadius: 12, padding: 12, fontSize: 13, fontWeight: '700' },
  cta: { minHeight: 54, borderRadius: 16, backgroundColor: palette.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaOff: { opacity: 0.45 },
  ctaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
  linkBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  link: { color: '#667085', fontSize: 13, fontWeight: '700' },
});
