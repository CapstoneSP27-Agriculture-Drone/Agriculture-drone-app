import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AuthPalettes } from '../../constants/theme';
import { PILOT_LOCATION, SERVICES } from '../../constants/data';
import { ServiceItem } from '../../types';
import { useAuth } from '../../stores/AuthContext';
import { Coords, GeoError, getCurrentPosition, reverseGeocode } from '../../domain/geo';

type LocationStatus = 'idle' | 'locating' | 'ready' | 'denied' | 'unsupported';

const customer = AuthPalettes.customer;
const CUSTOMER_LOGO = require('../../../assets/logo/logo-customer-transparent.png');
const serviceIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  'tire-patch': 'disc-outline',
  'tire-pump': 'speedometer-outline',
  'tube-replace': 'settings-outline',
  'battery-jump': 'battery-charging-outline',
  'chain-fix': 'construct-outline',
  'chain-clean': 'water-outline',
  'oil-change': 'water-outline',
  towing: 'car-outline',
};

export default function HomeScreen() {
  const { currentOrder } = useAuth();
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [coords, setCoords] = useState<Coords | null>(null);
  const [address, setAddress] = useState('Cổng KTX khu B, Làng Đại học, TP. Thủ Đức');

  const locate = useCallback(async () => {
    setLocationStatus('locating');
    try {
      const nextCoords = await getCurrentPosition();
      setCoords(nextCoords);
      setLocationStatus('ready');
      const name = await reverseGeocode(nextCoords.lat, nextCoords.lng);
      if (name) setAddress(name);
    } catch (error) {
      setLocationStatus(error instanceof GeoError && error.kind === 'unsupported' ? 'unsupported' : 'denied');
    }
  }, []);

  useEffect(() => {
    if (locationStatus === 'idle') void locate();
  }, [locate, locationStatus]);

  const handleEditAddress = () => {
    Alert.alert(
      'Đổi địa chỉ sự cố',
      'Bạn có thể cập nhật địa chỉ chi tiết ở bước xác nhận yêu cầu. Hiện tại Fix&Go đang dùng vị trí GPS của bạn.',
      [{ text: 'Đã hiểu' }],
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

  const openCurrentOrder = () => {
    if (currentOrder) router.push('/(customer)/searching');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.hero}>
          <View style={styles.heroHeader}>
            <View style={styles.brandRow}>
              <Image source={CUSTOMER_LOGO} style={styles.brandLogo} resizeMode="contain" />
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(customer)/profile')}
              style={styles.avatarButton}
              activeOpacity={0.8}
            >
              <Ionicons name="person-outline" size={21} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

        </View>

        <TouchableOpacity style={styles.locationCard} onPress={handleEditAddress} activeOpacity={0.85}>
          <View style={styles.locationIcon}>
            <Ionicons name="navigate" size={19} color={customer.accent} />
          </View>
          <View style={styles.locationCopy}>
            <Text style={styles.eyebrow}>VỊ TRÍ HIỆN TẠI CỦA BẠN</Text>
            <Text style={styles.locationText} numberOfLines={1}>{locationStatus === 'locating' ? 'Đang lấy vị trí…' : address}</Text>
            <View style={styles.gpsLine}>
              <Ionicons
                name={locationStatus === 'denied' || locationStatus === 'unsupported' ? 'location-outline' : 'locate-outline'}
                size={13}
                color={locationStatus === 'ready' ? '#198754' : '#98A2B3'}
              />
              <Text style={[styles.gpsText, locationStatus === 'ready' && styles.gpsReady]}>
                {locationStatus === 'ready'
                  ? `Đã định vị GPS · ±${Math.round(coords?.accuracy ?? 0)}m`
                  : locationStatus === 'locating'
                    ? 'Đang định vị…'
                    : 'Đang dùng vị trí mẫu'}
              </Text>
            </View>
          </View>
          <View style={styles.locationActions}>
            <TouchableOpacity style={styles.squareAction} onPress={locate} disabled={locationStatus === 'locating'}>
              {locationStatus === 'locating'
                ? <ActivityIndicator size="small" color={customer.accent} />
                : <Ionicons name="locate-outline" size={18} color={customer.accent} />}
            </TouchableOpacity>
            <Text style={styles.changeText}>Đổi</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.mapCard}>
          <View style={styles.mapPattern}>
            <View style={[styles.mapRoad, styles.mapRoadOne]} />
            <View style={[styles.mapRoad, styles.mapRoadTwo]} />
            <View style={[styles.mapRoad, styles.mapRoadThree]} />
            <View style={styles.mapPin}><Ionicons name="location" size={20} color="#FFFFFF" /></View>
          </View>
          <View style={styles.mapOverlay}>
            <View style={styles.nearbyCopy}>
              <Ionicons name="bicycle" size={17} color="#FFFFFF" />
              <Text style={styles.nearbyText}>5 thợ gần nhất đang trực tuyến</Text>
            </View>
            <View style={styles.gpsBadge}><Text style={styles.gpsBadgeText}>ĐỊNH VỊ GPS</Text></View>
          </View>
        </View>

        {currentOrder && (
          <TouchableOpacity style={styles.activeOrderCard} onPress={openCurrentOrder} activeOpacity={0.85}>
            <View style={styles.activeOrderIcon}><Ionicons name="time" size={20} color={customer.accent} /></View>
            <View style={styles.activeOrderCopy}>
              <Text style={styles.eyebrow}>YÊU CẦU ĐANG XỬ LÝ</Text>
              <Text style={styles.activeOrderTitle}>Fix&Go đang tìm thợ cho bạn</Text>
              <Text style={styles.activeOrderSub}>Chạm để theo dõi tiến độ cứu hộ</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#98A2B3" />
          </TouchableOpacity>
        )}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Chọn dịch vụ cần hỗ trợ</Text>
            <Text style={styles.sectionSubtitle}>Chạm để gọi thợ gần bạn</Text>
          </View>
          <Ionicons name="arrow-down" size={18} color="#98A2B3" />
        </View>

        <View style={styles.serviceGrid}>
          {SERVICES.map((service) => (
            <TouchableOpacity
              key={service.id}
              style={styles.serviceCard}
              onPress={() => handleSelectService(service)}
              activeOpacity={0.82}
            >
              <View style={styles.serviceTopRow}>
                <View style={styles.serviceIcon}><Ionicons name={serviceIcons[service.id] ?? 'construct-outline'} size={22} color={customer.accent} /></View>
                {service.badge && <View style={styles.serviceBadge}><Text style={styles.serviceBadgeText}>{service.badge}</Text></View>}
              </View>
              <Text style={styles.serviceName} numberOfLines={2}>{service.name}</Text>
              <Text style={styles.serviceDesc} numberOfLines={1}>{service.desc}</Text>
              <View style={styles.serviceFooter}>
                <Text style={styles.fromText}>Giá từ</Text>
                <Text style={styles.servicePrice}>{service.priceDisplay}<Text style={styles.currency}> ₫</Text></Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingBottom: 28 },
  hero: { backgroundColor: customer.accent, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 18, gap: 16 },
  heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandLogo: { width: 148, height: 50 },
  avatarButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  locationCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 14, padding: 13, gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#F1F5F9', shadowColor: '#0F172A', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 },
  locationIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  locationCopy: { flex: 1, minWidth: 0, gap: 2 },
  eyebrow: { color: '#98A2B3', fontSize: 10, fontWeight: '800', letterSpacing: 0.75 },
  locationText: { color: '#172033', fontSize: 13, fontWeight: '800' },
  gpsLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  gpsText: { color: '#98A2B3', fontSize: 10, fontWeight: '600' },
  gpsReady: { color: '#198754' },
  locationActions: { alignItems: 'center', gap: 2 },
  squareAction: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' },
  changeText: { color: customer.accent, fontSize: 10, fontWeight: '800' },
  mapCard: { height: 132, marginHorizontal: 16, marginTop: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: '#E8F0EA' },
  mapPattern: { flex: 1, backgroundColor: '#DCEBDD', position: 'relative', overflow: 'hidden' },
  mapRoad: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.82)', borderRadius: 20, transform: [{ rotate: '-23deg' }] },
  mapRoadOne: { width: 250, height: 22, top: 36, left: -30 },
  mapRoadTwo: { width: 250, height: 14, top: 84, right: -45, transform: [{ rotate: '28deg' }] },
  mapRoadThree: { width: 180, height: 12, top: -8, right: 36, transform: [{ rotate: '76deg' }] },
  mapPin: { position: 'absolute', top: 39, left: '46%', width: 42, height: 42, borderRadius: 21, backgroundColor: customer.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.72)', shadowColor: customer.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
  mapOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(15,23,42,0.70)' },
  nearbyCopy: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  nearbyText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  gpsBadge: { backgroundColor: '#D1FAE5', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 5 },
  gpsBadgeText: { color: '#047857', fontSize: 9, fontWeight: '900' },
  activeOrderCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 12, padding: 13, gap: 10, backgroundColor: '#FFF7ED', borderRadius: 16, borderWidth: 1, borderColor: customer.border },
  activeOrderIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  activeOrderCopy: { flex: 1, gap: 2 },
  activeOrderTitle: { color: '#172033', fontSize: 13, fontWeight: '800' },
  activeOrderSub: { color: '#667085', fontSize: 11 },
  sectionHeader: { marginHorizontal: 16, marginTop: 20, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: '#172033', fontSize: 18, fontWeight: '900', letterSpacing: -0.2 },
  sectionSubtitle: { color: '#98A2B3', fontSize: 12, marginTop: 2 },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  serviceCard: { width: '48.2%', minHeight: 142, padding: 13, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 7, elevation: 2 },
  serviceTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 },
  serviceIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
  serviceBadge: { backgroundColor: '#ECFDF3', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 4, maxWidth: 58 },
  serviceBadgeText: { color: '#087443', fontSize: 9, fontWeight: '900', textAlign: 'center' },
  serviceName: { color: '#172033', fontSize: 14, lineHeight: 18, fontWeight: '800' },
  serviceDesc: { color: '#98A2B3', fontSize: 11, marginTop: 3 },
  serviceFooter: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 12, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  fromText: { color: '#98A2B3', fontSize: 10, fontWeight: '700' },
  servicePrice: { color: customer.accent, fontSize: 16, fontWeight: '900' },
  currency: { fontSize: 10 },
});
