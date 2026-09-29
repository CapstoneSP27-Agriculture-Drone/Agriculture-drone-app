/**
 * CustomerHomeScreen — man trang chu dat dich vu.
 * Port tu CustomerHomeScreen.tsx (web).
 * Doi chinh:
 *   - div/span -> View/Text
 *   - onClick -> onPress
 *   - window.prompt -> Alert.prompt (iOS) hoac Modal (Android)
 *   - navigator.geolocation -> expo-location (qua domain/geo.ts)
 *   - className/tailwind -> StyleSheet
 */
import { useState, useCallback, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet,
  SafeAreaView, ActivityIndicator, Alert, Platform, FlatList,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { useAuth } from '../../stores/AuthContext';
import { SERVICES, PILOT_LOCATION } from '../../constants/data';
import { ServiceItem } from '../../types';
import { getCurrentPosition, reverseGeocode, GeoError, PILOT_FALLBACK, Coords } from '../../domain/geo';

type LocationStatus = 'idle' | 'locating' | 'ready' | 'denied' | 'unsupported';

export default function HomeScreen() {
  const { user } = useAuth();
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [coords, setCoords] = useState<Coords | null>(null);
  const [address, setAddress] = useState('Cong KTX khu B, Lang Dai hoc, Thu Duc');

  const locate = useCallback(async () => {
    setLocationStatus('locating');
    try {
      const c = await getCurrentPosition();
      setCoords(c);
      setLocationStatus('ready');
      const name = await reverseGeocode(c.lat, c.lng);
      if (name) setAddress(name);
    } catch (e) {
      setLocationStatus(e instanceof GeoError && e.kind === 'unsupported' ? 'unsupported' : 'denied');
    }
  }, []);

  // Xin quyen va lay vi tri ngay khi mo man
  useEffect(() => {
    if (locationStatus === 'idle') void locate();
  }, []);

  const handleEditAddress = () => {
    // Android khong co Alert.prompt; dung Alert voi 2 nut + TextInput rieng neu can
    // Pilot MVP: dung Alert thong bao, full UX se co Modal TextInput
    Alert.alert(
      'Chinh sua dia chi',
      'Tinh nang nhap dia chi tuy chinh se co trong phien ban tiep theo.\nHien tai dang dung vi tri GPS.',
      [{ text: 'OK' }],
    );
  };

  const handleSelectService = (service: ServiceItem) => {
    router.push({
      pathname: '/(customer)/confirm',
      params: {
        serviceId: service.id,
        address,
        lat: String(coords?.lat ?? PILOT_LOCATION.lat),
        lng: String(coords?.lng ?? PILOT_LOCATION.lng),
        gpsAccuracy: String(coords?.accuracy ?? 0),
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Xin chao{user?.fullName ? `, ${user.fullName}` : ''}!</Text>
          <Text style={styles.subtitle}>Ban can ho tro gi hom nay?</Text>
        </View>
        <TouchableOpacity onPress={() => router.push('/(customer)/profile')} style={styles.avatarBtn}>
          <Ionicons name="person-circle-outline" size={38} color="#1565C0" />
        </TouchableOpacity>
      </View>

      {/* Dia chi / Vi tri */}
      <TouchableOpacity style={styles.locationBar} onPress={handleEditAddress} activeOpacity={0.8}>
        <Ionicons name="location" size={18} color="#1565C0" />
        <Text style={styles.locationText} numberOfLines={1}>
          {locationStatus === 'locating' ? 'Dang lay vi tri...' : address}
        </Text>
        {locationStatus === 'locating' && <ActivityIndicator size="small" color="#1565C0" />}
        {locationStatus === 'denied' && (
          <TouchableOpacity onPress={locate} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.retryText}>Thu lai</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>

      {/* Danh sach dich vu */}
      <Text style={styles.sectionTitle}>Chon dich vu can ho tro</Text>
      <FlatList
        data={SERVICES}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.serviceCard}
            onPress={() => handleSelectService(item)}
            activeOpacity={0.85}
          >
            <View style={styles.serviceLeft}>
              <View style={styles.iconBox}>
                <Ionicons name="construct-outline" size={24} color="#1565C0" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.serviceNameRow}>
                  <Text style={styles.serviceName}>{item.name}</Text>
                  {item.badge && (
                    <View style={[styles.badge,
                      item.badgeColor === 'primary' ? styles.badgePrimary :
                      item.badgeColor === 'secondary' ? styles.badgeSecondary : styles.badgeTertiary
                    ]}>
                      <Text style={styles.badgeText}>{item.badge}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.serviceDesc} numberOfLines={1}>{item.desc}</Text>
              </View>
            </View>
            <View style={styles.serviceRight}>
              <Text style={styles.servicePrice}>{item.priceDisplay} d</Text>
              <Ionicons name="chevron-forward" size={18} color="#BDBDBD" />
            </View>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8F9FA' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12,
    backgroundColor: '#FFFFFF',
  },
  greeting: { fontSize: 18, fontWeight: '700', color: '#212121' },
  subtitle: { fontSize: 13, color: '#757575', marginTop: 2 },
  avatarBtn: { padding: 4 },
  locationBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginVertical: 10,
    backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
    borderWidth: 1, borderColor: '#E3F2FD',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 1,
  },
  locationText: { flex: 1, fontSize: 13, color: '#424242', fontWeight: '500' },
  retryText: { fontSize: 12, color: '#1565C0', fontWeight: '600' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#424242', paddingHorizontal: 16, marginBottom: 8 },
  list: { paddingHorizontal: 16, paddingBottom: 20, gap: 10 },
  serviceCard: {
    backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 2,
  },
  serviceLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  iconBox: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: '#E3F2FD',
    alignItems: 'center', justifyContent: 'center',
  },
  serviceNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  serviceName: { fontSize: 15, fontWeight: '700', color: '#212121' },
  serviceDesc: { fontSize: 12, color: '#9E9E9E' },
  serviceRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  servicePrice: { fontSize: 14, fontWeight: '700', color: '#1565C0' },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgePrimary: { backgroundColor: '#E3F2FD' },
  badgeSecondary: { backgroundColor: '#FFF3E0' },
  badgeTertiary: { backgroundColor: '#E8F5E9' },
  badgeText: { fontSize: 10, fontWeight: '700', color: '#1565C0' },
});
