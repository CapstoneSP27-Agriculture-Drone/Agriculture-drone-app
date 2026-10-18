import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tap as TouchableOpacity } from '../ui/Tap';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { AuthPalettes } from '@/constants/theme';

const TUTORIAL_STORAGE_KEY = 'fixgo_customer_tutorial_seen_v1';
const customer = AuthPalettes.customer;

export async function hasSeenCustomerTutorial(): Promise<boolean> {
    try {
        return (await SecureStore.getItemAsync(TUTORIAL_STORAGE_KEY)) === 'true';
    } catch {
        return false;
    }
}

export async function markCustomerTutorialSeen(): Promise<void> {
    try {
        await SecureStore.setItemAsync(TUTORIAL_STORAGE_KEY, 'true');
    } catch { /* ignore */ }
}

export async function resetCustomerTutorial(): Promise<void> {
    try {
        await SecureStore.deleteItemAsync(TUTORIAL_STORAGE_KEY);
    } catch { /* ignore */ }
}

export type Rect = { x: number; y: number; width: number; height: number };
export type TutorialTargetKey = 'location' | 'services' | 'promo' | 'sos';
export type TutorialRects = Partial<Record<TutorialTargetKey, Rect>>;

interface TutorialStep {
    target: TutorialTargetKey;
    title: string;
    description: string;
    icon: keyof typeof Ionicons.glyphMap;
    placement?: 'above' | 'below'; // bỏ trống = tự chọn theo chỗ trống
    accentBg?: string;
}

const STEPS: TutorialStep[] = [
    {
        target: 'location',
        title: 'Định vị & bản đồ',
        description: 'Fix&Go tự lấy GPS nơi xe gặp sự cố. Bấm nút định vị để cập nhật lại vị trí.',
        icon: 'location',
    },
    {
        target: 'promo',
        title: 'Báo giá minh bạch',
        description: 'Thợ đã xác minh KYC và báo giá trước khi sửa. Chưa có thợ thật ở khu vực test thì Thợ Bot sẽ tự nhận đơn sau ít giây.',
        icon: 'shield-checkmark',
    },
    {
        target: 'services',
        title: 'Chọn dịch vụ cần hỗ trợ',
        description: 'Chạm vào dịch vụ bên dưới (vá lốp, bơm lốp, kích bình...) để xem giá và gọi thợ.',
        icon: 'construct',
        placement: 'above',
    },
    {
        target: 'sos',
        title: 'Cứu hộ khẩn cấp (SOS)',
        description: 'Xe chết máy hoặc sự cố ban đêm? Bấm nút còi đỏ này để phát tín hiệu ưu tiên.',
        icon: 'flame',
        accentBg: '#C62828',
    },
];

// Nút SOS nằm trong layout tab nên Home không đo được -> ước lượng theo màn hình.
// Nếu lệch, chỉnh 3 hằng số này.
const SOS_SIZE = 58;
const SOS_RIGHT = 16;
const SOS_BOTTOM_EXTRA = 0; // cộng thêm nếu nút nằm cao hơn mép dưới safe area

const HOLE_PAD = 6;
const GAP = 10;
const ARROW = 10;
const DIM = 'rgba(15, 23, 42, 0.74)';

interface Props {
    visible: boolean;
    onClose: () => void;
    rects?: TutorialRects;
}

export function CustomerTutorialModal({ visible, onClose, rects }: Props) {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [stepIndex, setStepIndex] = useState(0);
    const [cardH, setCardH] = useState(150);

    useEffect(() => {
        if (visible) setStepIndex(0);
    }, [visible]);

    if (!visible) return null;

    const step = STEPS[stepIndex];
    const isLast = stepIndex === STEPS.length - 1;
    const cardBg = step.accentBg ?? customer.accent;

    const handleFinish = async () => {
        await markCustomerTutorialSeen();
        onClose();
    };
    const handleNext = () => (isLast ? void handleFinish() : setStepIndex((i) => i + 1));

    // ── Vùng được làm sáng ───────────────────────────────────────────────────
    const raw: Rect | undefined =
        step.target === 'sos'
            ? rects?.sos ?? {
            x: width - SOS_RIGHT - SOS_SIZE,
            y: height - insets.bottom - SOS_BOTTOM_EXTRA - SOS_SIZE,
            width: SOS_SIZE,
            height: SOS_SIZE,
        }
            : rects?.[step.target];

    const hole = raw && {
        x: Math.max(4, raw.x - HOLE_PAD),
        y: Math.max(0, raw.y - HOLE_PAD),
        w: Math.min(width - 8, raw.width + HOLE_PAD * 2),
        h: raw.height + HOLE_PAD * 2,
    };

    // ── Vị trí thẻ + mũi tên ─────────────────────────────────────────────────
    const cardW = Math.min(width - 32, 300);
    let cardTop = (height - cardH) / 2;
    let cardLeft = (width - cardW) / 2;
    let placeBelow = true;
    let arrowLeft = 0;
    let arrowTop = 0;

    if (hole) {
        const holeBottom = hole.y + hole.h;
        const spaceBelow = height - holeBottom;
        placeBelow =
            step.placement === 'above' ? false
                : step.placement === 'below' ? true
                    : spaceBelow >= cardH + GAP + ARROW + insets.bottom + 8;

        cardTop = placeBelow
            ? holeBottom + GAP + ARROW
            : Math.max(insets.top + 8, hole.y - GAP - ARROW - cardH);
        cardLeft = Math.min(Math.max(16, hole.x + hole.w / 2 - cardW / 2), width - 16 - cardW);

        const cx = hole.x + hole.w / 2;
        arrowLeft = Math.min(Math.max(cx - ARROW, cardLeft + 14), cardLeft + cardW - 14 - ARROW * 2);
        arrowTop = placeBelow ? holeBottom + GAP : cardTop + cardH;
    }

    return (
        <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => void handleFinish()}>
            <View style={StyleSheet.absoluteFill}>
                {/* Lớp tối: 4 mảnh quanh lỗ sáng (chạm vào vùng sáng bị chặn, tránh bấm nhầm) */}
                {hole ? (
                    <>
                        <View style={[styles.dim, { top: 0, left: 0, right: 0, height: hole.y }]} />
                        <View style={[styles.dim, { top: hole.y + hole.h, left: 0, right: 0, bottom: 0 }]} />
                        <View style={[styles.dim, { top: hole.y, left: 0, width: hole.x, height: hole.h }]} />
                        <View style={[styles.dim, { top: hole.y, left: hole.x + hole.w, right: 0, height: hole.h }]} />
                        <View
                            pointerEvents="none"
                            style={[styles.ring, { top: hole.y, left: hole.x, width: hole.w, height: hole.h }]}
                        />
                    </>
                ) : (
                    <View style={[styles.dim, StyleSheet.absoluteFill]} />
                )}

                {/* Mũi tên trỏ vào phần tử */}
                {hole && (
                    <View
                        pointerEvents="none"
                        style={[
                            styles.arrowBase,
                            { left: arrowLeft, top: arrowTop },
                            placeBelow
                                ? { borderBottomWidth: ARROW, borderBottomColor: cardBg }
                                : { borderTopWidth: ARROW, borderTopColor: cardBg },
                        ]}
                    />
                )}

                {/* Thẻ hướng dẫn nhỏ gọn */}
                <View
                    style={[styles.card, { top: cardTop, left: cardLeft, width: cardW, backgroundColor: cardBg }]}
                    onLayout={(e) => {
                        const h = Math.round(e.nativeEvent.layout.height);
                        if (Math.abs(h - cardH) > 1) setCardH(h);
                    }}
                >
                    <View style={styles.headerRow}>
                        <View style={styles.stepPill}>
                            <Text style={styles.stepPillText}>{stepIndex + 1}/{STEPS.length}</Text>
                        </View>
                        <Ionicons name={step.icon} size={18} color="#FFFFFF" />
                    </View>

                    <Text style={styles.title}>{step.title}</Text>
                    <Text style={styles.description}>{step.description}</Text>

                    <View style={styles.footer}>
                        <TouchableOpacity onPress={() => void handleFinish()} style={styles.skipBtn} activeOpacity={0.75}>
                            <Text style={styles.skipText}>Bỏ qua</Text>
                        </TouchableOpacity>

                        <View style={styles.dotsRow}>
                            {STEPS.map((_, i) => (
                                <View key={i} style={[styles.dot, i === stepIndex && styles.dotActive]} />
                            ))}
                        </View>

                        <TouchableOpacity onPress={handleNext} style={styles.nextBtn} activeOpacity={0.85}>
                            <Text style={[styles.nextText, { color: cardBg }]}>{isLast ? 'Đã hiểu' : 'Tiếp'}</Text>
                            <Ionicons name={isLast ? 'checkmark' : 'arrow-forward'} size={14} color={cardBg} />
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    dim: { position: 'absolute', backgroundColor: DIM },
    ring: {
        position: 'absolute',
        borderRadius: 16,
        borderWidth: 2,
        borderColor: '#FFFFFF',
    },
    arrowBase: {
        position: 'absolute',
        width: 0,
        height: 0,
        borderLeftWidth: ARROW,
        borderRightWidth: ARROW,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
    },
    card: {
        position: 'absolute',
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 10,
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 10,
    },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
    stepPill: { backgroundColor: 'rgba(255,255,255,0.24)', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
    stepPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
    title: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', marginBottom: 4 },
    description: { color: 'rgba(255,255,255,0.95)', fontSize: 13, lineHeight: 18, fontWeight: '500' },
    footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
    skipBtn: { paddingVertical: 6, paddingRight: 8 },
    skipText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', opacity: 0.9 },
    dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
    dotActive: { width: 14, backgroundColor: '#FFFFFF' },
    nextBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 16,
    },
    nextText: { fontSize: 13, fontWeight: '900' },
});