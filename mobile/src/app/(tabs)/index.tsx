import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import {
    Image,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';

import { Typography } from '../../constants/typography';
import { WeatherSummaryHeader } from '../../features/weather/components/WeatherSummaryHeader';
import { useWeatherLocation } from '../../features/weather/useWeatherLocation';

function formatSlashDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}/${m}/${d}`;
}

export default function DataTabScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const {
        data,
        isLoading,
        isRefreshing,
        permissionState,
        error,
        refresh,
        openLocationSettings,
    } = useWeatherLocation();

    const dateRangeLabel = useMemo(() => {
        const end = new Date();
        const start = new Date(end);
        start.setFullYear(end.getFullYear() - 1);
        return `${formatSlashDate(start)} - ${formatSlashDate(end)}`;
    }, []);

    const handleOpenWeather = () => {
        router.push('/weather' as never);
    };

    const showPlaceholderToast = (title: string, subtitle: string) => {
        Toast.show({
            type: 'info',
            text1: title,
            text2: subtitle,
        });
    };

    return (
        <View style={styles.root}>
            <StatusBar style="dark" />

            {/* Nền trời cố định tràn lên tận mép trên màn hình (sau cả StatusBar) */}
            <View
                pointerEvents="none"
                style={[styles.skyBackground, { height: insets.top + 250 }]}
            >
                <Image
                    source={require('../../../assets/images/sky-header.png')}
                    style={styles.skyImage}
                    resizeMode="cover"
                />
                {/* Phủ mờ nhẹ ở dưới để tiệp hẳn vào nền #F3F4F6, giữ rõ mây xanh phía trên */}
                <LinearGradient
                    colors={[
                        'rgba(243, 244, 246, 0)',
                        'rgba(243, 244, 246, 0.28)',
                        'rgba(243, 244, 246, 0.85)',
                        '#F3F4F6',
                    ]}
                    locations={[0, 0.48, 0.82, 1]}
                    style={StyleSheet.absoluteFill}
                />
            </View>

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingTop: insets.top + 8 },
                ]}
                contentInsetAdjustmentBehavior="never"
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={isRefreshing}
                        onRefresh={() => {
                            void refresh({ force: true, silent: false });
                        }}
                        progressViewOffset={insets.top}
                        tintColor="#0F766E"
                        colors={['#0F766E']}
                    />
                }
            >
                {/* Header: nút thông báo, quét mã và thời tiết */}
                <View style={styles.headerBlock}>
                    <View style={styles.topActionsRow}>
                        <Pressable
                            onPress={() =>
                                showPlaceholderToast('Thông báo', 'Danh sách thông báo sẽ được kết nối sau.')
                            }
                            accessibilityRole="button"
                            accessibilityLabel="Thông báo"
                            style={({ pressed }) => [
                                styles.circleButton,
                                pressed ? styles.pressed : null,
                            ]}
                        >
                            <Ionicons name="notifications-outline" size={20} color="#1F2937" />
                        </Pressable>

                        <Pressable
                            onPress={() =>
                                showPlaceholderToast('Quét mã', 'Tính năng quét mã thiết bị sẽ được kết nối sau.')
                            }
                            accessibilityRole="button"
                            accessibilityLabel="Quét mã"
                            style={({ pressed }) => [
                                styles.circleButton,
                                pressed ? styles.pressed : null,
                            ]}
                        >
                            <Ionicons name="scan-outline" size={20} color="#1F2937" />
                        </Pressable>
                    </View>

                    <Pressable
                        onPress={handleOpenWeather}
                        accessibilityRole="button"
                        accessibilityLabel="Xem chi tiết thời tiết"
                        style={({ pressed }) => [
                            styles.weatherTouchable,
                            pressed ? styles.weatherPressed : null,
                        ]}
                    >
                        <WeatherSummaryHeader
                            data={data}
                            isLoading={isLoading}
                            permissionState={permissionState}
                            error={error}
                            variant="light"
                            showChevron
                            onRetry={() => {
                                void refresh({ force: true, silent: false });
                            }}
                            onOpenSettings={() => {
                                void openLocationSettings();
                            }}
                        />
                    </Pressable>
                </View>

                {/* Bottom static section: Mission Data */}
                <View style={styles.sectionContainer}>
                    <View style={styles.sectionHeaderRow}>
                        <Text style={styles.sectionTitle}>Dữ liệu nhiệm vụ</Text>
                        <Pressable
                            onPress={() =>
                                showPlaceholderToast(
                                    'Tất cả dữ liệu',
                                    'Trang tổng hợp dữ liệu nhiệm vụ sẽ được triển khai ở bước tiếp theo.',
                                )
                            }
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Tất cả dữ liệu"
                            style={({ pressed }) => [
                                styles.allDataBtn,
                                pressed ? styles.pressed : null,
                            ]}
                        >
                            <Text style={styles.allDataText}>Tất cả dữ liệu</Text>
                            <Ionicons name="chevron-forward" size={15} color="#0F766E" />
                        </Pressable>
                    </View>

                    <Pressable
                        onPress={() =>
                            showPlaceholderToast('Bộ lọc thời gian', 'Chọn khoảng thời gian sẽ sớm được hỗ trợ.')
                        }
                        style={({ pressed }) => [
                            styles.dateRangeRow,
                            pressed ? styles.pressed : null,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Chọn khoảng thời gian"
                    >
                        <Text style={styles.dateRangeText}>{dateRangeLabel}</Text>
                        <Ionicons name="chevron-down" size={15} color="#4B5563" />
                    </Pressable>

                    {/* Empty state */}
                    <View style={styles.emptyState}>
                        <View style={styles.emptyIconWrap}>
                            <Ionicons name="document-text-outline" size={50} color="#0F766E" />
                        </View>
                        <Text style={styles.emptyText}>Không tìm thấy dữ liệu nào</Text>
                    </View>
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#F3F4F6',
    },
    skyBackground: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        overflow: 'hidden',
    },
    skyImage: {
        width: '100%',
        height: '100%',
        // Nếu muốn lấy phần mây phía trên hoặc phía dưới của ảnh gốc, có thể đổi top/bottom ở đây:
        // position: 'absolute', top: 0
    },
    scroll: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    scrollContent: {
        flexGrow: 1,
    },
    headerBlock: {
        paddingHorizontal: 18,
        paddingBottom: 18,
    },
    topActionsRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        alignItems: 'center',
        gap: 10,
        marginBottom: 14,
    },
    circleButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#0F172A',
        shadowOpacity: 0.08,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 2,
    },
    weatherTouchable: {
        borderRadius: 16,
        paddingVertical: 8,
        paddingHorizontal: 4,
    },
    weatherPressed: {
        backgroundColor: 'rgba(255, 255, 255, 0.32)',
    },
    sectionContainer: {
        flex: 1,
        paddingHorizontal: 18,
        paddingTop: 8,
        paddingBottom: 32,
    },
    sectionHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    sectionTitle: {
        ...Typography.sectionTitle,
        color: '#111827',
    },
    allDataBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        minHeight: 36,
        paddingLeft: 8,
    },
    allDataText: {
        ...Typography.sectionLink,
        color: '#0F766E',
    },
    dateRangeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 6,
        marginTop: 10,
        paddingVertical: 6,
    },
    dateRangeText: {
        ...Typography.dateRange,
        color: '#374151',
    },
    emptyState: {
        flex: 1,
        minHeight: 280,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
    },
    emptyIconWrap: {
        width: 84,
        height: 84,
        borderRadius: 42,
        backgroundColor: '#F0FDFA',
        borderWidth: 1,
        borderColor: '#2DD4BF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyText: {
        ...Typography.emptyState,
        color: '#9CA3AF',
        textAlign: 'center',
    },
    pressed: {
        opacity: 0.72,
    },
});