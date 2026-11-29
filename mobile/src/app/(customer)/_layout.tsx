/**
 * Customer Tab Layout — thay the CustomerBottomNav.tsx (web).
 * Dung expo-router Tabs thay vi custom bottom nav.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { Redirect, Tabs, router, usePathname } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
    Easing,
    ReduceMotion,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import Toast from 'react-native-toast-message';
import { AuthPalettes } from '../../constants/theme';
import { Order } from '../../api/orders';
import { customerRouteFor, CUSTOMER_WATCH_SEGMENTS } from '../../domain/order-route';
import { ORDER_STATUS_LABEL, isTerminal } from '../../domain/status';
import { isAdminAccount, useAuth } from '../../stores/AuthContext';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { CustomerNavigationProvider, useCustomerNavigation } from '../../stores/CustomerNavigationContext';

function showActiveOrderAlert(activeOrder: Order) {
    const target = customerRouteFor(activeOrder.status);
    Alert.alert(
        'Đơn cứu hộ đang diễn ra',
        `Bạn đang có đơn #${activeOrder.orderCode} (${activeOrder.serviceName}) đang được xử lý. Vui lòng hoàn tất hoặc hủy đơn hiện tại trước khi đặt đơn mới.`,
        [
            { text: 'Đóng', style: 'cancel' },
            {
                text: 'Tiếp tục theo dõi →',
                onPress: () => {
                    if (target) router.push(target);
                },
            },
        ],
    );
}

const CUSTOMER_TABS = [
    { route: 'index', label: 'Trang chủ', icon: 'home-outline' as const },
    { route: 'history', label: 'Lịch sử', icon: 'time-outline' as const },
    { route: 'profile', label: 'Hồ sơ', icon: 'person-outline' as const },
];

function CustomerTabBar({
                            navigation,
                            insets,
                        }: {
    navigation: { navigate: (route: string) => void };
    insets: { bottom: number };
}) {
    const layout = useResponsiveLayout();
    const { offset, rescueRef } = useCustomerNavigation();
    const pathname = usePathname();
    const { currentOrder, isCheckingActiveOrder, refreshCustomerOrder } = useAuth();
    const [checkingRescue, setCheckingRescue] = useState(false);
    const [primaryWidth, setPrimaryWidth] = useState(0);
    const indicatorX = useSharedValue(0);
    const activeIndex = pathname.includes('/history') ? 1 : pathname.includes('/profile') ? 2 : 0;
    const itemWidth = primaryWidth / CUSTOMER_TABS.length;
    // Giảm kích thước vòng tròn xuống 36px để nằm gọn bên trong thanh bar cùng với chữ bên dưới
    const indicatorSize = 36;

    useEffect(() => {
        if (!itemWidth) return;
        indicatorX.set(
            withTiming(activeIndex * itemWidth + (itemWidth - indicatorSize) / 2, {
                duration: 240,
                easing: Easing.bezier(0.23, 1, 0.32, 1),
                reduceMotion: ReduceMotion.System,
            }),
        );
    }, [activeIndex, indicatorSize, indicatorX, itemWidth]);

    const indicatorStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: indicatorX.get() }],
    }));
    const barStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: offset.get() }],
    }));

    const hideTabBar = [
        '/rescue',
        '/confirm',
        '/searching',
        '/tracking',
        '/quote-review',
        '/completed',
        '/order-detail',
        '/account-info',
    ].some((segment) => pathname.includes(segment));

    if (hideTabBar) return null;

    const handlePressRescue = async () => {
        if (checkingRescue) return;
        if (currentOrder && !isTerminal(currentOrder.status)) {
            showActiveOrderAlert(currentOrder);
            return;
        }
        if (isCheckingActiveOrder) {
            setCheckingRescue(true);
            try {
                const synced = await refreshCustomerOrder();
                if (synced && !isTerminal(synced.status)) {
                    showActiveOrderAlert(synced);
                    return;
                }
            } finally {
                setCheckingRescue(false);
            }
        }
        router.push('/(customer)/rescue');
    };

    return (
        <Animated.View pointerEvents="box-none" style={[styles.tabBarOuter, { paddingBottom: Math.max(insets.bottom, 8) }, barStyle]}>
            <View pointerEvents="box-none" style={[styles.tabBarRow, layout.contentStyle, { paddingHorizontal: layout.gutter }]}>
                <View
                    style={[styles.primaryNav, { height: layout.isCompact ? 70 : 66 }]}
                    onLayout={(event) => setPrimaryWidth(event.nativeEvent.layout.width)}
                >
                    <Animated.View
                        pointerEvents="none"
                        style={[styles.activeIndicator, { width: indicatorSize, height: indicatorSize }, indicatorStyle]}
                    />
                    {CUSTOMER_TABS.map((tab, index) => {
                        const active = index === activeIndex;
                        return (
                            <TouchableOpacity
                                key={tab.route}
                                style={styles.primaryTab}
                                onPress={() => navigation.navigate(tab.route)}
                                activeOpacity={0.82}
                                accessibilityRole="tab"
                                accessibilityLabel={tab.label}
                                accessibilityState={{ selected: active }}
                            >
                                <View style={styles.primaryIcon}>
                                    <Ionicons
                                        name={tab.icon}
                                        size={21}
                                        color={active ? '#FFFFFF' : '#667085'}
                                    />
                                </View>
                                <Text
                                    maxFontSizeMultiplier={1.2}
                                    numberOfLines={1}
                                    style={[styles.primaryLabel, active && styles.primaryLabelActive]}
                                >
                                    {tab.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <View ref={rescueRef} collapsable={false}>
                    <TouchableOpacity
                        style={styles.rescueNav}
                        onPress={() => void handlePressRescue()}
                        activeOpacity={0.86}
                        accessibilityRole="button"
                        accessibilityLabel="Cứu hộ khẩn cấp"
                    >
                        <View style={styles.rescueFab}>
                            {checkingRescue ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                                <MaterialCommunityIcons name="alarm-light" size={27} color="#FFFFFF" />
                            )}
                        </View>
                    </TouchableOpacity>
                </View>
            </View>
        </Animated.View>
    );
}

/**
 * Đưa khách tới đúng màn theo trạng thái thật của đơn (không cần bấm tay), và khôi phục đơn đang
 * chạy khi mở lại app.
 */
function useCustomerOrderRouting() {
    const { currentOrder, setCurrentOrder, refreshCustomerOrder, user } = useAuth();
    const pathname = usePathname();
    const status = currentOrder?.status;

    useEffect(() => {
        if (isAdminAccount(user)) return;
        void refreshCustomerOrder();
    }, [user, refreshCustomerOrder]);

    useEffect(() => {
        if (!currentOrder || !status || isAdminAccount(user)) return;
        const target = customerRouteFor(status);
        // Nếu đơn đã chuyển sang trạng thái kết thúc (CANCELLED, NO_PARTNER_FOUND, EXPIRED),
        // luôn dọn sạch currentOrder ngay cả khi khách đang đứng ở màn Home để ẩn ngay Active Banner.
        if (target === null) {
            Toast.show({
                type: 'info',
                text1:
                    status === 'NO_PARTNER_FOUND'
                        ? 'Hiện chưa có thợ nào gần bạn nhận đơn. Vui lòng thử lại sau.'
                        : `Đơn ${currentOrder?.orderCode ?? ''}: ${ORDER_STATUS_LABEL[status] ?? status}.`,
            });
            setCurrentOrder(null);
            if (CUSTOMER_WATCH_SEGMENTS.some((segment) => pathname.includes(segment))) {
                router.replace('/(customer)');
            }
            return;
        }
        if (!CUSTOMER_WATCH_SEGMENTS.some((segment) => pathname.includes(segment))) return;
        if (!pathname.includes(target.replace('/(customer)', ''))) router.replace(target);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, pathname, user]);
}

export default function CustomerLayout() {
    const { authed, user } = useAuth();
    useCustomerOrderRouting();
    if (authed && isAdminAccount(user)) {
        return <Redirect href="/(mechanic)/admin-kyc" />;
    }
    return (
        <CustomerNavigationProvider>
        <Tabs
            tabBar={(props) => <CustomerTabBar navigation={{ navigate: (name) => { const route = props.state.routes.find((r) => r.name === name); if (route) props.navigateToTab(route.key); } }} insets={props.insets} />}
            screenOptions={{
                headerShown: false,
                animation: 'none',
                tabBarStyle: { position: 'absolute', backgroundColor: 'transparent', borderTopWidth: 0, elevation: 0 },
            }}
        >
            <Tabs.Screen
                name="index"
                options={{
                    title: 'Trang chủ',
                    tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color as string} />,
                }}
            />
            <Tabs.Screen
                name="history"
                options={{
                    title: 'Lịch sử',
                    tabBarIcon: ({ color, size }) => <Ionicons name="time-outline" size={size} color={color as string} />,
                }}
            />
            <Tabs.Screen
                name="rescue"
                options={{
                    title: 'Cứu hộ khẩn cấp',
                }}
            />
            <Tabs.Screen
                name="profile"
                options={{
                    title: 'Hồ sơ',
                    tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color as string} />,
                }}
            />
            {/* Man an tab bar (custom tabBar chi hien 3 tab). KHONG dung `href: null`: SDK 58 map thanh `hidden`, va tab hidden dang focus se bi redirect ve Home. */}
            <Tabs.Screen name="confirm" options={{}} />
            <Tabs.Screen name="searching" options={{}} />
            <Tabs.Screen name="tracking" options={{}} />
            <Tabs.Screen name="quote-review" options={{}} />
            <Tabs.Screen name="completed" options={{}} />
            <Tabs.Screen name="order-detail" options={{}} />
            <Tabs.Screen name="support" options={{}} />
            <Tabs.Screen name="account-info" options={{}} />
        </Tabs>
        </CustomerNavigationProvider>
    );
}

const styles = StyleSheet.create({
    tabBarOuter: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: 'transparent',
        paddingTop: 8,
        zIndex: 10,
    },
    tabBarRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 10,
    },
    primaryNav: {
        alignItems: 'stretch',
        backgroundColor: '#FFFFFF',
        borderColor: '#E7EAF0',
        borderRadius: 33,
        borderWidth: 1,
        flex: 1,
        flexDirection: 'row',
        height: 66,
        overflow: 'hidden',
        position: 'relative',
        shadowColor: '#0F172A',
        shadowOpacity: 0.08,
        shadowRadius: 8,
        elevation: 3,
    },
    activeIndicator: {
        backgroundColor: AuthPalettes.customer.accent,
        borderRadius: 18,
        left: 0,
        position: 'absolute',
        shadowColor: AuthPalettes.customer.accent,
        shadowOpacity: 0.22,
        shadowRadius: 5,
        // Đặt top = 6 để khớp hoàn toàn với vị trí của primaryIcon bên trong thanh bar
        top: 6,
        zIndex: 0,
    },
    primaryTab: {
        alignItems: 'center',
        flex: 1,
        height: '100%',
        justifyContent: 'center',
        gap: 2,
        zIndex: 1,
    },
    primaryIcon: {
        alignItems: 'center',
        height: 36,
        justifyContent: 'center',
        width: 36,
    },
    primaryLabel: {
        color: '#667085',
        fontSize: 11.5,
        fontWeight: '700',
        textAlign: 'center',
    },
    primaryLabelActive: {
        color: AuthPalettes.customer.accent,
    },
    rescueNav: {
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderColor: '#E7EAF0',
        borderRadius: 33,
        borderWidth: 1,
        height: 66,
        justifyContent: 'center',
        shadowColor: '#0F172A',
        shadowOpacity: 0.08,
        shadowRadius: 8,
        width: 66,
        elevation: 3,
    },
    rescueFab: {
        alignItems: 'center',
        backgroundColor: '#C62828',
        borderColor: '#FFFFFF',
        borderRadius: 25,
        borderWidth: 3,
        elevation: 4,
        height: 50,
        justifyContent: 'center',
        shadowColor: '#C62828',
        shadowOpacity: 0.32,
        shadowRadius: 7,
        width: 50,
    },
});
