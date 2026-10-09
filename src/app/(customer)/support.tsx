import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';

const customer = AuthPalettes.customer;

export default function SupportScreen() {
  const layout = useResponsiveLayout();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityLabel="Quay lại">
            <Ionicons name="arrow-back" size={22} color="#172033" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>FIX&GO</Text>
            <Text style={styles.title}>Hỗ trợ khách hàng</Text>
          </View>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.iconBox}>
            <Ionicons name="headset" size={28} color={customer.accent} />
          </View>
          <Text style={styles.cardTitle}>Cần trợ giúp ngay?</Text>
          <Text style={styles.cardBody}>Đội ngũ Fix&Go luôn sẵn sàng hỗ trợ bạn trong suốt chuyến cứu hộ.</Text>
          <TouchableOpacity
            style={styles.callButton}
            onPress={() => void Linking.openURL('tel:19006868')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Gọi hotline Fix&Go"
          >
            <Ionicons name="call" size={19} color="#FFFFFF" />
            <Text style={styles.callButtonText}>Gọi hotline 1900 6868</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoCard}>
          <Ionicons name="shield-checkmark-outline" size={22} color="#198754" />
          <View style={styles.infoCopy}>
            <Text style={styles.infoTitle}>Hỗ trợ an toàn 24/7</Text>
            <Text style={styles.infoBody}>Nếu đang trong chuyến cứu hộ, bạn có thể gọi hỗ trợ bất cứ lúc nào.</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  eyebrow: { color: customer.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { marginTop: 2, color: '#172033', fontSize: 24, fontWeight: '900' },
  heroCard: { alignItems: 'center', padding: 22, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#EEF2F6', gap: 8 },
  iconBox: { width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: customer.soft },
  cardTitle: { color: '#172033', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  cardBody: { color: '#667085', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  callButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%', marginTop: 8, paddingVertical: 14, gap: 8, backgroundColor: customer.accent, borderRadius: 14 },
  callButtonText: { flexShrink: 1, textAlign: 'center', color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  infoCard: { flexDirection: 'row', alignItems: 'flex-start', padding: 16, gap: 11, backgroundColor: '#ECFDF3', borderRadius: 16 },
  infoCopy: { flex: 1, gap: 3 },
  infoTitle: { color: '#087443', fontSize: 14, fontWeight: '900' },
  infoBody: { color: '#3D6B53', fontSize: 12, lineHeight: 18 },
});
