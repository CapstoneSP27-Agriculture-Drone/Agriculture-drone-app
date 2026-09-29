/**
 * Man chon vai tro: Khach / Tho / Tiem.
 * Port tu AuthRoleSelectScreen.tsx (web).
 * Doi: div/span/button -> View/Text/TouchableOpacity.
 */
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, Image } from 'react-native';
import { router } from 'expo-router';
import { EntryDestination } from '../../stores/AuthContext';

export default function RoleScreen() {
  const go = (dest: EntryDestination) => {
    router.push({ pathname: '/(auth)/phone', params: { dest } });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.logo}>Fix&Go</Text>
          <Text style={styles.tagline}>Cứu hộ xe máy tận nơi - nhanh, minh bạch và an toàn</Text>
        </View>

        <View style={styles.cards}>
          <TouchableOpacity style={[styles.card, styles.cardPrimary]} onPress={() => go('customer')} activeOpacity={0.85}>
            <Text style={styles.cardIcon}>🛵</Text>
            <Text style={styles.cardTitle}>Tôi cần cứu hộ</Text>
            <Text style={styles.cardDesc}>Đăng ký / Đăng nhập tài khoản khác</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.card, styles.cardSecondary]} onPress={() => go('mechanic')} activeOpacity={0.85}>
            <Text style={styles.cardIcon}>🔧</Text>
            <Text style={styles.cardTitle}>Tôi là thợ / Đối tác</Text>
            <Text style={styles.cardDesc}>Đăng nhập app nhận đơn</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.linkBtn} onPress={() => go('register')} activeOpacity={0.7}>
            <Text style={styles.linkText}>Đăng ký làm đối tác mới →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center', gap: 32 },
  header: { alignItems: 'center', gap: 8 },
  logo: { fontSize: 36, fontWeight: '800', color: '#1565C0', letterSpacing: -1 },
  tagline: { fontSize: 14, color: '#5C6370', textAlign: 'center', lineHeight: 20 },
  cards: { gap: 12 },
  card: {
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  cardPrimary: { backgroundColor: '#1565C0' },
  cardSecondary: { backgroundColor: '#F5F5F5', borderWidth: 1.5, borderColor: '#E0E0E0' },
  cardIcon: { fontSize: 32, marginBottom: 4 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  cardDesc: { fontSize: 13, color: 'rgba(255,255,255,0.8)', textAlign: 'center' },
  linkBtn: { alignItems: 'center', paddingVertical: 12 },
  linkText: { fontSize: 14, color: '#1565C0', fontWeight: '500' },
});

// Override cardSecondary text color
// (tach rieng vi cardTitle dung 1 style)
