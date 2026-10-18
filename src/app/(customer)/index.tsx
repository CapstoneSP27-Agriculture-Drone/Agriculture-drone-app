import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { OsmMapView, OsmMapViewHandle } from '../../components/OsmMapView';
import { ActiveOrderBanner } from '../../components/ActiveOrderBanner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import Toast from 'react-native-toast-message';

import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { PILOT_LOCATION, SERVICES } from '../../constants/data';
import { customerRouteFor } from '../../domain/order-route';
import { isTerminal } from '../../domain/status';
import { Skeleton } from '../../ui/states';
import { useAuth } from '../../stores/AuthContext';
import { ServiceItem } from '../../types';
import { Coords, GeoError, getCurrentPosition, reverseGeocode } from '../../domain/geo';
import { fetchServices } from '../../api/services';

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

const DEFAULT_MAP_REGION = {
    latitude: PILOT_LOCATION.lat,
    longitude: PILOT_LOCATION.lng,
    latitudeDelta: 0.012,
    longitudeDelta: 0.012,
};

export default function HomeScreen() {
    const layout = useResponsiveLayout();
    const { currentOrder, isCheckingActiveOrder, refreshCustomerOrder } = useAuth();
    const activeOrder = currentOrder && !isTerminal(currentOrder.status) ? currentOrder : null;
    const mapRef = useRef<OsmMapViewHandle | null>(null);
    const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
    const [coords, setCoords] = useState<Coords | null>(null);
    const [address, setAddress] = useState('');
    const [checkingServiceId, setCheckingServiceId] = useState<string | null>(null);

    // Đồng bộ lại trạng thái đơn đang hoạt động mỗi khi khách quay về màn hình Trang chủ
    useFocusEffect(
        useCallback(() => {
            void refreshCustomerOrder();
        }, [refreshCustomerOrder])
    );

    // ── Services (fetch từ API, fallback về data tĩnh có dấu tiếng Việt) ──────
    const [services, setServices] = useState<ServiceItem[]>(SERVICES);
    const [servicesLoading, setServicesLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const remote = await fetchServices();
                if (!cancelled && remote && remote.length > 0) {
                    setServices(remote);
                }
            } catch (err) {
                // Lỗi mạng, BE chưa chạy hoặc timeout → giữ nguyên SERVICES tĩnh (có dấu)
            } finally {
                if (!cancelled) {
                    setServicesLoading(false);
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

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

    useEffect(() => {
        if (!coords) return;
        mapRef.current?.animateToRegion({
            latitude: coords.lat,
            longitude: coords.lng,
            latitudeDelta: 0.012,
            longitudeDelta: 0.012,
        }, 650);
    }, [coords]);

    const centerMap = () => {
        const latitude = coords?.lat ?? PILOT_LOCATION.lat;
        const longitude = coords?.lng ?? PILOT_LOCATION.lng;
        mapRef.current?.animateToRegion({
            latitude,
            longitude,
            latitudeDelta: 0.012,
            longitudeDelta: 0.012,
        }, 450);
    };

    const handleEditAddress = () => {
        Alert.alert(
            'Đổi địa chỉ sự cố',
            'Bạn có thể cập nhật địa chỉ chi tiết ở bước xác nhận yêu cầu. Hiện tại Fix&Go đang dùng vị trí GPS của bạn.',
            [{ text: 'Đã hiểu' }],
        );
    };

    const openCurrentOrder = () => {
        if (!activeOrder) return;
        router.push(customerRouteFor(activeOrder.status) ?? '/(customer)/searching');
    };

    const handleSelectService = async (service: ServiceItem) => {
        if (checkingServiceId) return;
        if (activeOrder) {
            Alert.alert(
                'Đơn cứu hộ đang diễn ra',
                `Bạn đang có đơn #${activeOrder.orderCode} (${activeOrder.serviceName}) đang được xử lý. Vui lòng hoàn tất hoặc hủy đơn hiện tại trước khi đặt đơn mới.`,
                [
                    { text: 'Đóng', style: 'cancel' },
                    { text: 'Tiếp tục theo dõi →', onPress: openCurrentOrder },
                ],
            );
            return;
        }
        // Lớp 2: Nếu vừa mở app và đang đợi API kiểm tra đơn active lần đầu, đợi kết quả trước khi cho mở form
        if (isCheckingActiveOrder) {
            setCheckingServiceId(service.id);
            try {
                const synced = await refreshCustomerOrder();
                if (synced && !isTerminal(synced.status)) {
                    Toast.show({
                        type: 'info',
                        text1: 'Bạn đang có một cuốc cứu hộ chưa hoàn tất',
                        text2: `Đang chuyển về đơn #${synced.orderCode}...`,
                    });
                    router.push(customerRouteFor(synced.status) ?? '/(customer)/searching');
                    return;
                }
            } finally {
                setCheckingServiceId(null);
            }
        }
        router.push({
            pathname: '/(customer)/confirm',
            params: {
                serviceId: service.id,
                address: address || 'Cổng KTX khu B, Làng Đại học, TP. Thủ Đức',
                lat: String(coords?.lat ?? PILOT_LOCATION.lat),
                lng: String(coords?.lng ?? PILOT_LOCATION.lng),
                gpsAccuracy: String(coords?.accuracy ?? 0),
            },
        });
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top']}>
            <ScrollView
                contentContainerStyle={[styles.scroll, layout.contentStyle]}
                showsVerticalScrollIndicator={false}
                contentInsetAdjustmentBehavior="never"
                nestedScrollEnabled
            >
                <View style={[styles.hero, { paddingHorizontal: layout.gutter }]}>
                    <View style={styles.heroHeader}>
                        <View style={styles.brandRow}>
                            <Image source={CUSTOMER_LOGO} style={styles.brandLogo} resizeMode="contain" />
                        </View>
                        <TouchableOpacity accessibilityLabel="Mở tài khoản"
                                          onPress={() => router.push('/(customer)/profile')}
                                          style={styles.avatarButton}
                                          activeOpacity={0.8}
                        >
                            <Ionicons name="person-outline" size={21} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                </View>

                {activeOrder && (
                    <View style={{ marginHorizontal: layout.gutter, marginTop: 12 }}>
                        <ActiveOrderBanner
                            variant="customer"
                            orderCode={activeOrder.orderCode}
                            status={activeOrder.status}
                            serviceName={activeOrder.serviceName}
                            counterpartName={activeOrder.partner?.fullName}
                            addressText={activeOrder.addressText}
                            onPress={openCurrentOrder}
                        />
                    </View>
                )}

                <TouchableOpacity style={[styles.locationCard, { marginHorizontal: layout.gutter }]} onPress={handleEditAddress} activeOpacity={0.85}>
                    <View style={styles.locationIcon}>
                        <Ionicons name="navigate" size={19} color={customer.accent} />
                    </View>
                    <View style={styles.locationCopy}>
                        <Text style={styles.eyebrow}>VỊ TRÍ HIỆN TẠI CỦA BẠN</Text>
                        <Text style={styles.locationText} numberOfLines={1}>{locationStatus === 'locating' ? 'Đang lấy vị trí…' : address || 'Chưa xác định vị trí'}</Text>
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
                                        : 'Đang dùng vị trí khu vực thí điểm'}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.locationActions}>
                        <TouchableOpacity accessibilityLabel="Định vị lại vị trí hiện tại" style={styles.squareAction} onPress={locate} disabled={locationStatus === 'locating'}>
                            {locationStatus === 'locating'
                                ? <ActivityIndicator size="small" color={customer.accent} />
                                : <Ionicons name="locate-outline" size={18} color={customer.accent} />}
                        </TouchableOpacity>
                        <Text style={styles.changeText}>Đổi</Text>
                    </View>
                </TouchableOpacity>

                <View style={[styles.mapCard, { height: layout.homeMapHeight, marginHorizontal: layout.gutter }]}>
                    <OsmMapView
                        ref={mapRef}
                        style={StyleSheet.absoluteFill}
                        initialRegion={DEFAULT_MAP_REGION}
                        zoomEnabled
                        scrollEnabled
                        markers={[
                            {
                                id: 'user',
                                latitude: coords?.lat ?? PILOT_LOCATION.lat,
                                longitude: coords?.lng ?? PILOT_LOCATION.lng,
                                title: locationStatus === 'ready' ? 'Vị trí của bạn' : 'Vị trí khu vực thí điểm',
                                color: customer.accent,
                            },
                        ]}
                    />
                    <View pointerEvents="none" style={styles.mapStatusPill}>
                        <Ionicons
                            name={locationStatus === 'ready' ? 'locate' : 'location-outline'}
                            size={13}
                            color={locationStatus === 'ready' ? '#047857' : '#667085'}
                        />
                        <Text style={styles.mapStatusText}>
                            {locationStatus === 'ready' ? 'Định vị GPS' : 'Khu vực thí điểm'}
                        </Text>
                    </View>
                    <TouchableOpacity accessibilityLabel="Về vị trí hiện tại của tôi" style={styles.mapCenterButton} onPress={centerMap} activeOpacity={0.8}>
                        <Ionicons name="locate-outline" size={18} color={customer.accent} />
                    </TouchableOpacity>
                </View>

                <View style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.sectionTitle}>Chọn dịch vụ cần hỗ trợ</Text>
                        <Text style={styles.sectionSubtitle}>Chạm để gọi thợ gần bạn</Text>
                    </View>
                    <Ionicons name="arrow-down" size={18} color="#5F6B7A" />
                </View>

                {servicesLoading ? (
                    <View style={[styles.serviceGrid, { paddingHorizontal: layout.gutter, gap: layout.gridGap }]}>
                        {[0, 1, 2, 3].map((i) => <Skeleton key={i} width={layout.cardWidth} height={150} radius={18} />)}
                    </View>
                ) : (
                    <View style={[styles.serviceGrid, { paddingHorizontal: layout.gutter, gap: layout.gridGap }]}>
                        {(services.length > 0 ? services : SERVICES).map((service) => (
                            <TouchableOpacity
                                key={service.id}
                                style={[styles.serviceCard, { width: layout.cardWidth, padding: layout.isCompact ? 10 : 13 }]}
                                onPress={() => handleSelectService(service)}
                                activeOpacity={0.82}
                            >
                                <View style={styles.serviceTopRow}>
                                    <View style={styles.serviceIcon}>
                                        {checkingServiceId === service.id ? (
                                            <ActivityIndicator size="small" color={customer.accent} />
                                        ) : (
                                            <Ionicons name={serviceIcons[service.id] ?? 'construct-outline'} size={22} color={customer.accent} />
                                        )}
                                    </View>
                                    {service.badge && <View style={styles.serviceBadge}><Text style={styles.serviceBadgeText}>{service.badge}</Text></View>}
                                </View>
                                <Text style={styles.serviceName}>{service.name}</Text>
                                <Text style={styles.serviceDesc}>{service.desc}</Text>
                                <View style={styles.serviceFooter}>
                                    <Text style={styles.fromText}>Giá từ</Text>
                                    <Text style={styles.servicePrice}>{service.priceDisplay}<Text style={styles.currency}> ₫</Text></Text>
                                </View>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}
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
    eyebrow: { color: '#5F6B7A', fontSize: 12, fontWeight: '800', letterSpacing: 0.75 },
    locationText: { color: '#172033', fontSize: 13, fontWeight: '800' },
    gpsLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    gpsText: { color: '#5F6B7A', fontSize: 12, fontWeight: '600' },
    gpsReady: { color: '#157347' },
    locationActions: { alignItems: 'center', gap: 2 },
    squareAction: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center' },
    changeText: { color: customer.accent, fontSize: 12, fontWeight: '800' },
    mapCard: { height: 168, marginHorizontal: 10, marginTop: 12, borderRadius: 18, overflow: 'hidden', backgroundColor: '#E8F0EA', borderWidth: 1, borderColor: '#E5E7EB', shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 8, elevation: 3 },
    mapPin: { width: 42, height: 42, borderRadius: 21, backgroundColor: customer.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.82)', shadowColor: customer.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
    mapStatusPill: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.92)' },
    mapStatusText: { color: '#344054', fontSize: 12, fontWeight: '800' },
    mapCenterButton: { position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 11, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', shadowColor: '#0F172A', shadowOpacity: 0.12, shadowRadius: 5, elevation: 3 },
    activeOrderCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 12, padding: 13, gap: 10, backgroundColor: '#FFF7ED', borderRadius: 16, borderWidth: 1, borderColor: customer.border },
    activeOrderIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
    activeOrderCopy: { flex: 1, gap: 2 },
    activeOrderTitle: { color: '#172033', fontSize: 13, fontWeight: '800' },
    activeOrderSub: { color: '#667085', fontSize: 12 },
    sectionHeader: { marginHorizontal: 16, marginTop: 20, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sectionTitle: { color: '#172033', fontSize: 18, fontWeight: '900', letterSpacing: -0.2 },
    sectionSubtitle: { color: '#5F6B7A', fontSize: 12, marginTop: 2 },
    serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
    serviceCard: { width: '48.2%', minHeight: 142, padding: 13, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 7, elevation: 2 },
    serviceTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 },
    serviceIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
    serviceBadge: { backgroundColor: '#ECFDF3', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 4, maxWidth: 58 },
    serviceBadgeText: { color: '#087443', fontSize: 12, fontWeight: '900', textAlign: 'center' },
    serviceName: { color: '#172033', fontSize: 14, lineHeight: 18, fontWeight: '800' },
    serviceDesc: { color: '#5F6B7A', fontSize: 12, marginTop: 3 },
    serviceFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'baseline', justifyContent: 'space-between', marginTop: 12, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
    fromText: { color: '#5F6B7A', fontSize: 12, fontWeight: '700' },
    servicePrice: { color: customer.accent, fontSize: 16, fontWeight: '900' },
    currency: { fontSize: 12 },
});