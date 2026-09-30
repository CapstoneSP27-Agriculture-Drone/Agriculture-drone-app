/**
 * Chọn luồng đăng nhập: khách hàng hoặc đối tác.
 * Mỗi luồng có brand color riêng và được dùng tiếp ở màn hình phone/OTP.
 */
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EntryDestination } from '../../stores/AuthContext';
import { AuthPalettes } from '../../constants/theme';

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
          <TouchableOpacity
            style={[
              styles.card,
              {
                backgroundColor: AuthPalettes.customer.accent,
                shadowColor: AuthPalettes.customer.accent,
              },
            ]}
            onPress={() => go('customer')}
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityLabel="Đăng nhập khách hàng"
          >
            <View style={styles.cardMark}>
              <Text style={styles.cardMarkText}>KH</Text>
            </View>
            <Text style={styles.cardTitle}>Tôi cần cứu hộ</Text>
            <Text style={styles.cardDesc}>Đăng ký hoặc đăng nhập tài khoản khách hàng</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.card,
              {
                backgroundColor: AuthPalettes.partner.accent,
                shadowColor: AuthPalettes.partner.accent,
              },
            ]}
            onPress={() => go('mechanic')}
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityLabel="Đăng nhập đối tác"
          >
            <View style={styles.cardMark}>
              <Text style={styles.cardMarkText}>ĐT</Text>
            </View>
            <Text style={styles.cardTitle}>Tôi là thợ / Đối tác</Text>
            <Text style={styles.cardDesc}>Đăng nhập để nhận đơn và quản lý công việc</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkBtn}
            onPress={() => go('register')}
            activeOpacity={0.7}
            accessibilityRole="link"
          >
            <Text style={styles.linkText}>Đăng ký làm đối tác mới →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    gap: 32,
    paddingHorizontal: 24,
  },
  header: {
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    color: AuthPalettes.partner.accent,
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -1,
  },
  tagline: {
    color: '#5C6370',
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 320,
    textAlign: 'center',
  },
  cards: {
    gap: 12,
  },
  card: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 20,
    elevation: 4,
    gap: 6,
    padding: 20,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
  },
  cardMark: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 999,
    height: 44,
    justifyContent: 'center',
    marginBottom: 4,
    width: 44,
  },
  cardMarkText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  cardDesc: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: 13,
    textAlign: 'center',
  },
  linkBtn: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  linkText: {
    color: AuthPalettes.partner.accent,
    fontSize: 14,
    fontWeight: '600',
  },
});
