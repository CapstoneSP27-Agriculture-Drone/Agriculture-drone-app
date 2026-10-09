import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { usePartnerPolling } from '../../hooks/use-partner-polling';
import { useAuth } from '../../stores/AuthContext';

const partnerPalette = AuthPalettes.partner;

export default function PartnerReviewsScreen() {
  const layout = useResponsiveLayout();
  const { stats } = useAuth();
  usePartnerPolling(10000);
  const rating = stats?.averageRating ?? null;
  const reviewCount = stats?.reviewCount ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View>
          <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text>
          <Text style={styles.title}>Đánh giá</Text>
          <Text style={styles.subtitle}>Uy tín của bạn sau mỗi lần cứu hộ</Text>
        </View>

        <View style={[styles.ratingCard, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={styles.ratingMain}>
            <Text style={styles.ratingValue}>{rating != null ? rating.toFixed(1) : '--'}</Text>
            <View style={styles.stars}>{Array.from({ length: 5 }).map((_, index) => <Ionicons key={index} name={index < Math.round(rating ?? 0) ? 'star' : 'star-outline'} size={17} color="#F59E0B" />)}</View>
            <Text style={styles.ratingCount}>{reviewCount} đánh giá từ khách hàng</Text>
          </View>
        </View>

        <View style={styles.emptyCard}>
          <Ionicons name="chatbubbles-outline" size={32} color="#5F6B7A" />
          <Text style={styles.emptyTitle}>Chưa có danh sách nhận xét</Text>
          <Text style={styles.emptyText}>Backend hiện cung cấp điểm trung bình và số lượng đánh giá. Nội dung từng nhận xét sẽ hiển thị khi API được kết nối.</Text>
        </View>
      </ScrollView>
      <PartnerBottomNav active="reviews" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20, gap: 14 },
  eyebrow: { color: partnerPalette.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  subtitle: { color: '#667085', fontSize: 12, marginTop: 4 },
  ratingCard: { flexDirection: 'row', gap: 16, backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#EEF2F6' },
  ratingMain: { minWidth: 105, alignItems: 'center', justifyContent: 'center', gap: 5 },
  ratingValue: { color: '#172033', fontSize: 40, fontWeight: '900', letterSpacing: -1 },
  stars: { flexDirection: 'row', gap: 2 },
  ratingCount: { color: '#5F6B7A', fontSize: 10, textAlign: 'center', lineHeight: 14 },
  emptyCard: { alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 22, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D0D5DD' },
  emptyTitle: { color: '#172033', fontSize: 15, fontWeight: '900' },
  emptyText: { color: '#667085', fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
