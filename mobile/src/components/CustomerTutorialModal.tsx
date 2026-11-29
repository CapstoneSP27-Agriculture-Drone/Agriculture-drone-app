import { useCallback, useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';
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

const HOLE_PAD = 6;
const GAP = 10;
const ARROW = 10;
const DIM = 'rgba(15, 23, 42, 0.74)';

interface Props {
    visible: boolean;
    onClose: () => void;
    rects?: TutorialRects;
    measureSos?: () => Promise<Rect | undefined>;
}

export function CustomerTutorialModal(props: Props) {
    return props.visible ? <TutorialOverlay {...props} /> : null;
}

function TutorialOverlay({ onClose, rects, measureSos }: Props) {
    const window = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [stepIndex, setStepIndex] = useState(0);
    const [cardH, setCardH] = useState(150);
    const overlayRef = useRef<ViewInstance>(null);
    const [overlayFrame, setOverlayFrame] = useState<Rect | null>(null);
    const [sosRect, setSosRect] = useState<Rect>();
    const width = overlayFrame?.width ?? window.width;
    const height = overlayFrame?.height ?? window.height;

    const measureOverlay = useCallback(() => {
        overlayRef.current?.measureInWindow((x, y, width, height) => {
            if (width > 0 && height > 0) setOverlayFrame({ x, y, width, height });
        });
    }, []);

    useEffect(() => {
        if (STEPS[stepIndex].target !== 'sos' || !measureSos) return;
        let cancelled = false;
        void measureSos().then((rect) => {
            if (!cancelled) setSosRect(rect);
        });
        return () => { cancelled = true; };
    }, [stepIndex, measureSos, window.width, window.height]);

    const step = STEPS[stepIndex];
    const isLast = stepIndex === STEPS.length - 1;
    const cardBg = step.accentBg ?? customer.accent;

    const handleFinish = async () => {
        await markCustomerTutorialSeen();
        onClose();
    };
    const handleNext = () => (isLast ? void handleFinish() : setStepIndex((i) => i + 1));

    // ── Vùng được làm sáng ───────────────────────────────────────────────────
    const raw = step.target === 'sos' ? sosRect ?? rects?.sos : rects?.[step.target];
    // Both measurements use window coordinates; subtract the modal's measured origin.
    // Its actual bounds may differ from useWindowDimensions on edge-to-edge Android.
    const left = raw ? Math.max(4, raw.x - (overlayFrame?.x ?? 0) - HOLE_PAD) : 0;
    const top = raw ? Math.max(0, raw.y - (overlayFrame?.y ?? 0) - HOLE_PAD) : 0;
    const right = raw ? Math.min(width - 4, raw.x - (overlayFrame?.x ?? 0) + raw.width + HOLE_PAD) : 0;
    const bottom = raw ? Math.min(height, raw.y - (overlayFrame?.y ?? 0) + raw.height + HOLE_PAD) : 0;
    const hole = raw && right > left && bottom > top
        ? { x: left, y: top, w: right - left, h: bottom - top }
        : undefined;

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
        arrowTop = placeBelow ? cardTop - ARROW : cardTop + cardH;
    }

    return (
        <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onShow={measureOverlay} onRequestClose={() => void handleFinish()}>
            <View ref={overlayRef} collapsable={false} onLayout={measureOverlay} style={StyleSheet.absoluteFill} accessibilityViewIsModal>
                {/* Lớp tối: 4 mảnh quanh lỗ sáng (chạm vào vùng sáng bị chặn, tránh bấm nhầm) */}
                {hole ? (
                    <>
                        <View style={[styles.dim, { top: 0, left: 0, right: 0, height: hole.y }]} />
                        <View style={[styles.dim, { top: hole.y + hole.h, left: 0, right: 0, bottom: 0 }]} />
                        <View style={[styles.dim, { top: hole.y, left: 0, width: hole.x, height: hole.h }]} />
                        <View style={[styles.dim, { top: hole.y, left: hole.x + hole.w, right: 0, height: hole.h }]} />
                        <View
                            pointerEvents="none"
                            style={[styles.ring, { top: hole.y, left: hole.x, width: hole.w, height: hole.h, borderRadius: step.target === 'sos' ? hole.w / 2 : 16 }]}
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
