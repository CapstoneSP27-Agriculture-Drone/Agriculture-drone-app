import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';

export default function Screen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.c}>
        <TouchableOpacity onPress={() => router.back()} style={styles.back}>
          <Text style={styles.backText}>← Quay lai</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Chi Tiet Don</Text>
        <Text style={styles.sub}>Dang port sang React Native — Phase 3</Text>
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFF' },
  c: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  back: { position: 'absolute', top: 16, left: 16 },
  backText: { fontSize: 15, color: '#1565C0' },
  title: { fontSize: 22, fontWeight: '700', color: '#212121' },
  sub: { fontSize: 14, color: '#9E9E9E' },
});
