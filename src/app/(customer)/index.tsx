import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import {
    ActivityIndicator,
    Alert,
    Image,
    NativeScrollEvent,
    NativeSyntheticEvent,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { OsmMapView, OsmMapViewHandle } from '../../components/OsmMapView';
import { ActiveOrderBanner } from '../../components/ActiveOrderBanner';
import {
    CustomerTutorialModal,
    hasSeenCustomerTutorial,
    Rect,
    TutorialRects,
} from '../../components/CustomerTutorialModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
import { useCustomerNavigation, useCustomerTabScroll } from '../../stores/CustomerNavigationContext';

type LocationStatus = 'idle' | 'locating' | 'ready' | 'denied' | 'unsupported';

const customer = AuthPalettes.customer;
const CUSTOMER_LOGO = require('../../../assets/logo/logo-customer-transparent.png');

// ── Thiết kế 3 Banner Ưu Đãi đồng bộ nhận diện thương hiệu Fix&Go ────────────
const BANNER_AUTO_PLAY_MS = 5000;
interface PromoBannerItem {
    id: string;
    badge: string;
    title: string;
    subtitle: string;
    bg: string;
    borderColor: string;
    accentColor: string;
    badgeBg: string;
    circleBg: string;
    icon: keyof typeof Ionicons.glyphMap;
}

const PROMO_BANNERS: PromoBannerItem[] = [
    {
        id: 'banner-1',
        badge: 'ĐIỀU PHỐI THÔNG MINH',
        title: ' Sử dụng GPS phân công thợ',
        subtitle: 'Tìm thợ sửa xe gần nhất trong bán kính khoảng 2–3 km',
        bg: '#FFF4ED',
        borderColor: '#FFD6AE',
        accentColor: '#EA580C',
        badgeBg: '#FFEDD5',
        circleBg: '#FFEDD5',
        icon: 'navigate-outline',
    },
    {
        id: 'banner-2',
        badge: 'CAM KẾT MINH BẠCH',
        title: 'Báo giá trước khi sửa xe',
        subtitle: 'Thợ đã xác minh KYC · Không lo chặt chém',
        bg: '#EFF6FF',
        borderColor: '#BFDBFE',
        accentColor: '#1D4ED8',
        badgeBg: '#DBEAFE',
        circleBg: '#DBEAFE',
        icon: 'shield-checkmark',
    },
    {
        id: 'banner-3',
        badge: 'CỨU HỘ 24/7',
        title: 'Có mặt nhanh chỉ từ 15 phút',
        subtitle: 'Hỗ trợ tận nơi khắp khu vực TP. Thủ Đức',
        bg: '#ECFDF5',
        borderColor: '#A7F3D0',
        accentColor: '#047857',
        badgeBg: '#D1FAE5',
        circleBg: '#D1FAE5',
        icon: 'flash',
    },
];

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
    const { onScroll, bottomPadding } = useCustomerTabScroll();
    const { measureRescue, setTutorialActive } = useCustomerNavigation();
    const { tutorial } = useLocalSearchParams<{ tutorial?: string }>();
    const { currentOrder, isCheckingActiveOrder, refreshCustomerOrder } = useAuth();
    const activeOrder = currentOrder && !isTerminal(currentOrder.status) ? currentOrder : null;
    const mapRef = useRef<OsmMapViewHandle | null>(null);
    const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
    const [coords, setCoords] = useState<Coords | null>(null);
    const [address, setAddress] = useState('');
    const [checkingServiceId, setCheckingServiceId] = useState<string | null>(null);

    // ── Tutorial: state + ref để đo vị trí các phần tử ────────────────────────
    const [showTutorial, setShowTutorial] = useState(false);
    const [tutorialRects, setTutorialRects] = useState<TutorialRects>({});

    const pageScrollRef = useRef<ScrollViewInstance | null>(null);
    const locationBlockRef = useRef<ViewInstance>(null);
    const servicesHeaderRef = useRef<ViewInstance>(null);
    const bannerWrapperRef = useRef<ViewInstance>(null);

    // insetX: thu hẹp hai bên (margin ngang của phần tử con)
    // insetTop: bỏ phần margin trên của phần tử con đầu tiên (margin không "gộp" trong RN)
    const measureRef = (ref: React.RefObject<ViewInstance | null>, insetX = 0, insetTop = 0) =>
        new Promise<Rect | undefined>((resolve) => {
            const node = ref.current;
            if (!node) return resolve(undefined);
            node.measureInWindow((x, y, width, height) => {
                if (!width || !height) return resolve(undefined);
                resolve({
                    x: x + insetX,
                    y: y + insetTop,
                    width: width - insetX * 2,
                    height: height - insetTop,
                });
            });
        });

    const startTutorial = useCallback(async () => {
        setTutorialActive(true);
        // Cuộn lên đầu để toạ độ đo được khớp với những gì người dùng thấy
        pageScrollRef.current?.scrollTo({ y: 0, animated: false });
        await new Promise((r) => setTimeout(r, 80));
        const [location, services, promo, sos] = await Promise.all([
            measureRef(locationBlockRef, layout.gutter, 14),
            measureRef(servicesHeaderRef),
            measureRef(bannerWrapperRef),
            measureRescue(),
        ]);
        setTutorialRects({ location, services, promo, sos });
        setShowTutorial(true);
    }, [layout.gutter, measureRescue, setTutorialActive]);

    useEffect(() => () => setTutorialActive(false), [setTutorialActive]);

    useEffect(() => {
        if (tutorial) {
            void startTutorial();
            return;
        }
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        hasSeenCustomerTutorial().then((seen) => {
            if (cancelled || seen) return;
            // chờ layout xong mới đo
            timer = setTimeout(() => {
                if (!cancelled) void startTutorial();
            }, 700);
        });
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [tutorial, startTutorial]);

    // ── State & Ref cho Banner Carousel ───────────────────────────────────────
    const bannerScrollRef = useRef<ScrollViewInstance | null>(null);
    const [bannerWidth, setBannerWidth] = useState(0);
    const [activeBannerIndex, setActiveBannerIndex] = useState(0);
    const isDraggingBannerRef = useRef(false);

    useEffect(() => {
        if (bannerWidth <= 0 || PROMO_BANNERS.length <= 1) return;

        const timer = setInterval(() => {
            if (isDraggingBannerRef.current) return;
            setActiveBannerIndex((prevIndex) => {
                const nextIndex = (prevIndex + 1) % PROMO_BANNERS.length;
                bannerScrollRef.current?.scrollTo({
                    x: nextIndex * bannerWidth,
                    animated: true,
                });
                return nextIndex;
            });
        }, BANNER_AUTO_PLAY_MS);

        return () => clearInterval(timer);
    }, [bannerWidth, activeBannerIndex]);

    const handleBannerMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        isDraggingBannerRef.current = false;
        if (bannerWidth <= 0) return;
        const offsetX = event.nativeEvent.contentOffset.x;
        const newIndex = Math.round(offsetX / bannerWidth);
        if (newIndex >= 0 && newIndex < PROMO_BANNERS.length) {
            setActiveBannerIndex(newIndex);
        }
    };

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
                ref={pageScrollRef}
                contentContainerStyle={[styles.scroll, layout.contentStyle, { paddingBottom: bottomPadding }]}
                onScroll={onScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                contentInsetAdjustmentBehavior="never"
                nestedScrollEnabled
            >
                <View style={[styles.hero, { paddingHorizontal: layout.gutter }]}>
                    <View style={styles.heroHeader}>
                        <View style={styles.brandRow}>
                            <Image source={CUSTOMER_LOGO} style={styles.brandLogo} resizeMode="contain" />
                        </View>
                        <View style={styles.headerRightActions}>
                            <TouchableOpacity
                                accessibilityLabel="Xem hướng dẫn sử dụng"
                                onPress={() => void startTutorial()}
                                style={styles.avatarButton}
                                activeOpacity={0.8}
                            >
                                <Ionicons name="bulb-outline" size={20} color="#FFFFFF" />
                            </TouchableOpacity>
                            <TouchableOpacity
                                accessibilityLabel="Mở tài khoản"
                                onPress={() => router.push('/(customer)/profile')}
                                style={styles.avatarButton}
                                activeOpacity={0.8}
                            >
                                <Ionicons name="person-outline" size={21} color="#FFFFFF" />
                            </TouchableOpacity>
                        </View>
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

                {/* Thẻ vị trí + bản đồ gộp chung một khối để Tutorial đo và làm sáng cả hai */}
                <View ref={locationBlockRef} collapsable={false}>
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
                </View>

                {/* ── Compact Promo Carousel (Thiết kế đồng bộ thương hiệu, gọn 92px) ── */}
                <View
                    ref={bannerWrapperRef}
                    collapsable={false}
                    style={[styles.bannerWrapper, { marginHorizontal: layout.gutter }]}
                    onLayout={(e) => setBannerWidth(e.nativeEvent.layout.width)}
                >
                    {bannerWidth > 0 && (
                        <>
                            <ScrollView
                                ref={bannerScrollRef}
                                horizontal
                                pagingEnabled
                                showsHorizontalScrollIndicator={false}
                                nestedScrollEnabled
                                decelerationRate="fast"
                                scrollEventThrottle={16}
                                onScrollBeginDrag={() => {
                                    isDraggingBannerRef.current = true;
                                }}
                                onScrollEndDrag={() => {
                                    isDraggingBannerRef.current = false;
                                }}
                                onMomentumScrollEnd={handleBannerMomentumEnd}
                            >
                                {PROMO_BANNERS.map((banner) => (
                                    <View
                                        key={banner.id}
                                        style={[
                                            styles.promoCard,
                                            {
                                                width: bannerWidth,
                                                backgroundColor: banner.bg,
                                                borderColor: banner.borderColor,
                                            },
                                        ]}
                                    >
                                        <View style={[styles.promoDecorCircle, { backgroundColor: banner.circleBg }]} />
                                        <View style={styles.promoContent}>
                                            <View style={[styles.promoBadge, { backgroundColor: banner.badgeBg }]}>
                                                <Text style={[styles.promoBadgeText, { color: banner.accentColor }]}>
                                                    {banner.badge}
                                                </Text>
                                            </View>
                                            <Text style={styles.promoTitle} numberOfLines={1}>
                                                {banner.title}
                                            </Text>
                                            <Text style={styles.promoSubtitle} numberOfLines={1}>
                                                {banner.subtitle}
                                            </Text>
                                        </View>
                                        <View style={[styles.promoIconWrap, { backgroundColor: '#FFFFFF' }]}>
                                            <Ionicons name={banner.icon} size={28} color={banner.accentColor} />
                                        </View>
                                    </View>
                                ))}
                            </ScrollView>

                            <View pointerEvents="none" style={styles.bannerDotsRow}>
                                {PROMO_BANNERS.map((banner, index) => {
                                    const isActive = index === activeBannerIndex;
                                    return (
                                        <View
                                            key={banner.id}
                                            style={[
                                                styles.bannerDot,
                                                isActive && [
                                                    styles.bannerDotActive,
                                                    { backgroundColor: PROMO_BANNERS[activeBannerIndex]?.accentColor ?? customer.accent },
                                                ],
                                            ]}
                                        />
                                    );
                                })}
                            </View>
                        </>
                    )}
                </View>

                <View
                    ref={servicesHeaderRef}
                    collapsable={false}
                    style={[styles.sectionHeader, { marginHorizontal: layout.gutter }]}
                >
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

            <CustomerTutorialModal
                visible={showTutorial}
                rects={tutorialRects}
                measureSos={measureRescue}
                onClose={() => {
                    setShowTutorial(false);
                    setTutorialActive(false);
                }}
            />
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
    headerRightActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
    // ── Styles cho Compact Promo Banner ───────────────────────────────────────
    bannerWrapper: {
        marginTop: 12,
    },
    promoCard: {
        height: 92,
        borderRadius: 16,
        borderWidth: 1,
        paddingHorizontal: 14,
        paddingVertical: 11,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        overflow: 'hidden',
        position: 'relative',
    },
    promoDecorCircle: {
        position: 'absolute',
        right: -22,
        bottom: -28,
        width: 110,
        height: 110,
        borderRadius: 55,
        opacity: 0.65,
    },
    promoContent: {
        flex: 1,
        paddingRight: 12,
        gap: 3,
    },
    promoBadge: {
        alignSelf: 'flex-start',
        paddingHorizontal: 7,
        paddingVertical: 2.5,
        borderRadius: 6,
        marginBottom: 1,
    },
    promoBadgeText: {
        fontSize: 10,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    promoTitle: {
        color: '#0F172A',
        fontSize: 15,
        fontWeight: '900',
        letterSpacing: -0.2,
    },
    promoSubtitle: {
        color: '#475467',
        fontSize: 12,
        fontWeight: '600',
    },
    promoIconWrap: {
        width: 52,
        height: 52,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#0F172A',
        shadowOpacity: 0.06,
        shadowRadius: 6,
        elevation: 2,
    },
    bannerDotsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        marginTop: 7,
    },
    bannerDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#CBD5E1',
    },
    bannerDotActive: {
        width: 18,
    },
    activeOrderCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 12, padding: 13, gap: 10, backgroundColor: '#FFF7ED', borderRadius: 16, borderWidth: 1, borderColor: customer.border },
    activeOrderIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
    activeOrderCopy: { flex: 1, gap: 2 },
    activeOrderTitle: { color: '#172033', fontSize: 13, fontWeight: '800' },
    activeOrderSub: { color: '#667085', fontSize: 12 },
    sectionHeader: { marginHorizontal: 16, marginTop: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
