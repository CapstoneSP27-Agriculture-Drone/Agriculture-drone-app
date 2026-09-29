import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../../stores/AuthContext';

export default function registerScreen() {
  const { handleLogout } = useAuth();
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.c}>
        <Text style={styles.title}>Man Dang Ky Doi Tac - dang phat trien</Text>
        <Text style={styles.sub}>Coming soon — Phase 4</Text>
        <TouchableOpacity style={styles.btn} onPress={handleLogout}>
          <Text style={styles.btnText}>Dang xuat</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFF' },
  c: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 20, fontWeight: '700', color: '#212121', textAlign: 'center' },
  sub: { fontSize: 14, color: '#9E9E9E' },
  btn: { marginTop: 16, backgroundColor: '#E53935', borderRadius: 10, paddingHorizontal: 24, paddingVertical: 12 },
  btnText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
});
