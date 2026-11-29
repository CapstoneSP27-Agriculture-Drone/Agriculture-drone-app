/**
 * Nộp / nộp lại giấy tờ KYC cho tài khoản đối tác ĐÃ có hồ sơ — Native.
 * Dùng cho thợ vừa vào tiệm qua lời mời (chưa có giấy tờ) và thợ bị từ chối. Cần đủ ba ảnh như lúc đăng ký (BR06).
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { ImageAsset } from '../../api/uploads';
import { submitPartnerDocuments } from '../../api/partner';
import { AuthPalettes } from '../../constants/theme';
import { DocKey, DocUploadError, UploadedCache, uploadKycSet } from '../../domain/kyc-upload';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';
import { KycDocPicker } from '../../components/KycDocPicker';

const palette = AuthPalettes.partner;

export default function PartnerDocumentsScreen() {
  const layout = useResponsiveLayout();
  const { profile, refreshPartner } = useAuth();
  const rejected = profile?.verificationStatus === 'REJECTED';
  const [docs, setDocs] = useState<Partial<Record<DocKey, ImageAsset>>>({});
  const [docError, setDocError] = useState<Partial<Record<DocKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const uploaded = useRef<UploadedCache>({});

  const ready = !!docs.front && !!docs.back && !!docs.selfie;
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
      const updated = await submitPartnerDocuments(documents);
      Toast.show({ type: 'success', text1: 'Đã gửi giấy tờ', text2: 'Fix&Go duyệt trong vòng 24 giờ.' });
      await refreshPartner();
      router.replace(updated.partnerType === 'SHOP' ? '/(mechanic)/shop' : '/(mechanic)/dashboard');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Không gửi được hồ sơ.';
      if (e instanceof DocUploadError) setDocError((er) => ({ ...er, [e.doc]: e.message }));
      Toast.show({ type: 'error', text1: 'Gửi giấy tờ thất bại', text2: msg });
      setError(msg);
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Quay lại" style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Ionicons name="arrow-back" size={22} color="#172033" />
        </Pressable>
        <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text>
        <Text style={styles.title}>{rejected ? 'Gửi lại giấy tờ' : 'Bổ sung giấy tờ'}</Text>
        <Text style={styles.sub}>
          {rejected
            ? 'Hồ sơ trước chưa được duyệt. Chụp lại rõ nét ba ảnh dưới đây để Fix&Go xem xét lại.'
            : 'Fix&Go cần ảnh CCCD và chân dung của bạn để duyệt tài khoản thợ. Sau khi gửi, hồ sơ được duyệt trong vòng 24 giờ.'}
        </Text>

        <View style={styles.card}>
          <View style={styles.row}>
            <KycDocPicker label="Mặt trước" hint="Mặt có ảnh và số CCCD" icon="card-outline" value={docs.front ?? null} error={docError.front} onPick={(a) => pick('front', a)} />
            <KycDocPicker label="Mặt sau" hint="Mặt có đặc điểm nhận dạng" icon="swap-horizontal-outline" value={docs.back ?? null} error={docError.back} onPick={(a) => pick('back', a)} />
          </View>
          <KycDocPicker label="Ảnh chân dung" hint="Selfie rõ mặt, không đeo khẩu trang — dùng để đối chiếu CCCD." icon="happy-outline" selfie value={docs.selfie ?? null} error={docError.selfie} onPick={(a) => pick('selfie', a)} />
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
            <><Ionicons name="shield-checkmark-outline" size={20} color="#FFFFFF" /><Text style={styles.ctaText}>Gửi giấy tờ</Text></>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingTop: 8, paddingBottom: 28, gap: 14 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: palette.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  sub: { color: '#667085', fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', padding: 15, gap: 14 },
  row: { flexDirection: 'row', gap: 10 },
  error: { color: '#B42318', backgroundColor: '#FEF3F2', borderRadius: 12, padding: 12, fontSize: 13, fontWeight: '700' },
  cta: { minHeight: 54, borderRadius: 16, backgroundColor: palette.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaOff: { opacity: 0.45 },
  ctaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
});
