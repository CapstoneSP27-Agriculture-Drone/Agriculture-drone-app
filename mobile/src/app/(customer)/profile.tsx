import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';
import { InvitationsCard } from '../../components/InvitationsCard';
import { DemoBotStatus, getDemoBotStatus, toggleDemoBot } from '../../api/demo-bot';
import { resetCustomerTutorial } from '../../components/CustomerTutorialModal';
import { useCustomerTabScroll } from '../../stores/CustomerNavigationContext';

const customer = AuthPalettes.customer;

export default function ProfileScreen() {
    const layout = useResponsiveLayout();
    const { onScroll, bottomPadding } = useCustomerTabScroll();
    const { user, handleLogout: logout, refreshAccount } = useAuth();
    const [botStatus, setBotStatus] = useState<DemoBotStatus | null>(null);
    const [togglingBot, setTogglingBot] = useState(false);

    useEffect(() => {
        let cancelled = false;
        getDemoBotStatus()
            .then((s) => { if (!cancelled) setBotStatus(s); })
            .catch(() => { /* ignore if backend not updated yet */ });
        return () => { cancelled = true; };
    }, []);

    const handleToggleBot = async (nextValue: boolean) => {
        if (togglingBot) return;
        setTogglingBot(true);
        try {
            const updated = await toggleDemoBot(nextValue);
            setBotStatus(updated);
            Toast.show({
                type: 'success',
                text1: updated.enabled ? 'Đã BẬT Thợ Bot Tự Động' : 'Đã TẮT Thợ Bot Tự Động',
                text2: updated.enabled
                    ? `Bot sẽ tự nhận đơn sau ${updated.delaySeconds}s nếu chưa có thợ thật.`
                    : 'Hệ thống chỉ phát đơn cho thợ thật đang online.',
            });
        } catch {
            Alert.alert('Không thể đổi trạng thái', 'Không kết nối được API cấu hình Thợ Bot trên server.');
        } finally {
            setTogglingBot(false);
        }
    };

    const handleReplayTutorial = async () => {
        await resetCustomerTutorial();
        router.navigate({ pathname: '/(customer)', params: { tutorial: String(Date.now()) } });
    };

    const handleLogout = () => {
        Alert.alert('Đăng xuất?', 'Bạn có chắc muốn thoát tài khoản?', [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Đăng xuất', style: 'destructive', onPress: logout },
        ]);
    };

    const items = [
        {
            icon: 'bulb-outline',
            label: 'Hướng dẫn sử dụng ứng dụng',
            onPress: () => void handleReplayTutorial(),
        },
        {
            icon: 'help-circle-outline',
            label: 'Trợ giúp & Liên hệ',
            onPress: () => router.push('/(customer)/support'),
        },
    ];

    return (
        <SafeAreaView style={styles.safe} edges={['top']}>
            <ScrollView
                contentContainerStyle={[styles.scroll, layout.paddedContentStyle, { paddingBottom: bottomPadding }]}
                onScroll={onScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                contentInsetAdjustmentBehavior="never"
            >
                <View style={styles.header}>
                    <View>
                        <Text style={styles.eyebrow}>FIX&GO · KHÁCH HÀNG</Text>
                        <Text style={styles.headerTitle}>Tài khoản</Text>
                    </View>
                </View>

                <TouchableOpacity
                    style={styles.userCard}
                    onPress={() => router.push('/(customer)/account-info')}
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel="Mở thông tin tài khoản"
                >
                    <View style={styles.avatar}>
                        {user?.avatarUrl ? (
                            <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} contentFit="cover" />
                        ) : (
                            <Ionicons name="person" size={31} color={customer.accent} />
                        )}
                        <View style={styles.verifiedDot}><Ionicons name="checkmark" size={10} color="#FFFFFF" /></View>
                    </View>
                    <View style={styles.userCopy}>
                        <Text style={styles.userName}>{user?.fullName ?? 'Khách hàng Fix&Go'}</Text>
                        <View style={styles.verifiedLine}>
                            <Ionicons name="shield-checkmark" size={14} color="#157347" />
                            <Text style={styles.userSub}>Tài khoản đã xác thực</Text>
                        </View>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#5F6B7A" />
                </TouchableOpacity>

                <InvitationsCard onJoined={() => void refreshAccount()} />

                <View style={styles.sectionTitleRow}>
                    <Text style={styles.sectionTitle}>Chế độ trải nghiệm (Demo / Test)</Text>
                    <Text style={styles.sectionHint}>1 thiết bị</Text>
                </View>
                <View style={styles.botCard}>
                    <View style={styles.botHeader}>
                        <View style={styles.botIconWrap}>
                            <Ionicons name="hardware-chip-outline" size={20} color={customer.accent} />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.botTitle}>Thợ Bot Tự Động</Text>
                            <Text style={styles.botSub}>
                                {botStatus
                                    ? `${botStatus.botName} · Tự nhận sau ${botStatus.delaySeconds}s`
                                    : 'Tự động nhận đơn, di chuyển và gửi báo giá khi vùng test chưa có thợ thật'}
                            </Text>
                        </View>
                        {togglingBot ? (
                            <ActivityIndicator size="small" color={customer.accent} />
                        ) : (
                            <Switch
                                value={botStatus?.enabled ?? true}
                                onValueChange={handleToggleBot}
                                trackColor={{ false: '#CBD5E1', true: customer.accent }}
                                thumbColor="#FFFFFF"
                            />
                        )}
                    </View>
                </View>

                <View style={styles.sectionTitleRow}>
                    <Text style={styles.sectionTitle}>Thiết lập & hỗ trợ</Text>
                    <Text style={styles.sectionHint}>Tài khoản của bạn</Text>
                </View>
                <View style={styles.menuCard}>
                    {items.map((item, index) => (
                        <TouchableOpacity
                            key={item.label}
                            style={[styles.menuItem, index < items.length - 1 && styles.menuDivider]}
                            onPress={item.onPress}
                            activeOpacity={0.75}
                        >
                            <View style={styles.menuIcon}><Ionicons name={item.icon as any} size={19} color={customer.accent} /></View>
                            <Text style={styles.menuLabel}>{item.label}</Text>
                            <Ionicons name="chevron-forward" size={18} color="#5F6B7A" />
                        </TouchableOpacity>
                    ))}
                </View>

                <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
                    <Ionicons name="log-out-outline" size={20} color="#B42318" />
                    <Text style={styles.logoutText}>Đăng xuất tài khoản</Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: '#F8FAFC' },
    scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30, gap: 14 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    eyebrow: { color: customer.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
    headerTitle: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
    userCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
    avatar: { width: 64, height: 64, borderRadius: 22, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' },
    avatarImage: { width: '100%', height: '100%' },
    verifiedDot: { position: 'absolute', bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#198754', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
    userCopy: { flex: 1, minWidth: 0, gap: 4 },
    userName: { color: '#172033', fontSize: 18, fontWeight: '900' },
    verifiedLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    userSub: { flexShrink: 1, color: '#157347', fontSize: 12, fontWeight: '700' },
    sectionTitleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
    sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900' },
    sectionHint: { color: '#5F6B7A', fontSize: 12 },
    botCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', padding: 14 },
    botHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    botIconWrap: { width: 38, height: 38, borderRadius: 12, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
    botTitle: { color: '#172033', fontSize: 14, fontWeight: '800' },
    botSub: { color: '#5F6B7A', fontSize: 12, lineHeight: 17 },
    menuCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', overflow: 'hidden' },
    menuItem: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 14, paddingVertical: 13 },
    menuDivider: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
    menuIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: customer.soft, alignItems: 'center', justifyContent: 'center' },
    menuLabel: { flex: 1, color: '#344054', fontSize: 13, fontWeight: '700' },
    logoutButton: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1.5, borderColor: '#FECDCA' },
    logoutText: { color: '#B42318', fontSize: 14, fontWeight: '800' },
});
