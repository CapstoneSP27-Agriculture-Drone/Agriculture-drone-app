import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';

const partnerPalette = AuthPalettes.partner;
const REVIEW_ROWS = [
  { name: 'Trần Thị Mai Lan', time: 'Hôm nay', rating: 5, text: 'Thợ đến rất nhanh, tư vấn rõ ràng và vá xe sạch sẽ.' },
  { name: 'Nguyễn Hoàng Nam', time: '2 ngày trước', rating: 5, text: 'Đúng giá báo trước, thao tác chuyên nghiệp.' },
  { name: 'Lê Minh Anh', time: '5 ngày trước', rating: 4, text: 'Hỗ trợ nhiệt tình, sẽ tiếp tục sử dụng Fix&Go.' },
];

export default function PartnerReviewsScreen() {
  const layout = useResponsiveLayout();
  const { stats } = useAuth();
  const rating = stats?.averageRating ?? 4.9;
  const reviewCount = stats?.reviewCount ?? 52;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View>
          <Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text>
          <Text style={styles.title}>Đánh giá</Text>
          <Text style={styles.subtitle}>Uy tín của bạn sau mỗi lần cứu hộ</Text>
        </View>

        <View style={[styles.ratingCard, layout.isCompact && { flexDirection: 'column' }]}>
          <View style={styles.ratingMain}><Text style={styles.ratingValue}>{rating.toFixed(1)}</Text><View style={styles.stars}>{Array.from({ length: 5 }).map((_, index) => <Ionicons key={index} name="star" size={17} color="#F59E0B" />)}</View><Text style={styles.ratingCount}>{reviewCount} đánh giá từ khách hàng</Text></View>
          <View style={styles.distribution}>
            {[5, 4, 3, 2, 1].map((star, index) => <View key={star} style={styles.distributionRow}><Text style={styles.distributionLabel}>{star}</Text><Ionicons name="star" size={12} color="#F59E0B" /><View style={styles.distributionTrack}><View style={[styles.distributionFill, { width: `${[88, 9, 3, 0, 0][index]}%` }]} /></View></View>)}
          </View>
        </View>

        <View style={styles.highlight}><View style={styles.highlightIcon}><Ionicons name="ribbon" size={20} color={partnerPalette.accent} /></View><View style={styles.highlightCopy}><Text style={styles.highlightTitle}>Bạn đang làm rất tốt</Text><Text style={styles.highlightSub}>Tỷ lệ đánh giá tích cực cao hơn 96% đối tác trong khu vực.</Text></View></View>

        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Nhận xét gần đây</Text><Text style={styles.sectionHint}>{reviewCount} tổng cộng</Text></View>
        <View style={styles.reviewList}>
          {REVIEW_ROWS.map((review, index) => <View key={review.name} style={[styles.review, index < REVIEW_ROWS.length - 1 && styles.reviewDivider]}><View style={styles.reviewTop}><View style={styles.reviewerAvatar}><Text style={styles.reviewerInitial}>{review.name.charAt(0)}</Text></View><View style={styles.reviewerCopy}><Text style={styles.reviewerName}>{review.name}</Text><Text style={styles.reviewTime}>{review.time}</Text></View><View style={styles.reviewStars}>{Array.from({ length: review.rating }).map((_, star) => <Ionicons key={star} name="star" size={13} color="#F59E0B" />)}</View></View><Text style={styles.reviewText}>“{review.text}”</Text></View>)}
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
  ratingCount: { color: '#98A2B3', fontSize: 10, textAlign: 'center', lineHeight: 14 },
  distribution: { flex: 1, gap: 5, justifyContent: 'center' },
  distributionRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  distributionLabel: { color: '#667085', fontSize: 10, width: 9, textAlign: 'right', fontWeight: '700' },
  distributionTrack: { flex: 1, height: 6, backgroundColor: '#F2F4F7', borderRadius: 4, overflow: 'hidden' },
  distributionFill: { height: '100%', borderRadius: 4, backgroundColor: partnerPalette.accent },
  highlight: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, backgroundColor: partnerPalette.soft, borderRadius: 16, borderWidth: 1, borderColor: partnerPalette.border },
  highlightIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  highlightCopy: { flex: 1, gap: 2 },
  highlightTitle: { color: '#172033', fontSize: 13, fontWeight: '900' },
  highlightSub: { color: '#667085', fontSize: 11, lineHeight: 15 },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900' },
  sectionHint: { color: '#98A2B3', fontSize: 11, fontWeight: '700' },
  reviewList: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', overflow: 'hidden' },
  review: { padding: 14, gap: 10 },
  reviewDivider: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  reviewerAvatar: { width: 36, height: 36, borderRadius: 13, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center' },
  reviewerInitial: { color: partnerPalette.accent, fontSize: 15, fontWeight: '900' },
  reviewerCopy: { flex: 1, gap: 2 },
  reviewerName: { color: '#344054', fontSize: 13, fontWeight: '800' },
  reviewTime: { color: '#98A2B3', fontSize: 10 },
  reviewStars: { flexDirection: 'row', gap: 1 },
  reviewText: { color: '#667085', fontSize: 12, lineHeight: 18, fontStyle: 'italic' },
});
