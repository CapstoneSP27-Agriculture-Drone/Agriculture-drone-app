import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import type { ViewInstance } from 'react-native';
import { type NativeScrollEvent, type NativeSyntheticEvent, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReduceMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useResponsiveLayout } from '../hooks/use-responsive-layout';
import type { Rect } from '../components/CustomerTutorialModal';

interface CustomerNavigationValue {
    offset: SharedValue<number>;
    barHeight: number;
    rescueRef: RefObject<ViewInstance | null>;
    tutorialActive: RefObject<boolean>;
    setTutorialActive: (active: boolean) => void;
    measureRescue: () => Promise<Rect | undefined>;
}

const CustomerNavigationContext = createContext<CustomerNavigationValue | null>(null);

export function CustomerNavigationProvider({ children }: { children: ReactNode }) {
    const layout = useResponsiveLayout();
    const insets = useSafeAreaInsets();
    const offset = useSharedValue(0);
    const rescueRef = useRef<ViewInstance>(null);
    const tutorialActive = useRef(false);
    const barHeight = (layout.isCompact ? 70 : 66) + 8 + Math.max(insets.bottom, 8);

    const setTutorialActive = useCallback((active: boolean) => {
        tutorialActive.current = active;
        if (active) offset.set(0);
    }, [offset]);

    const measureRescue = useCallback(() => new Promise<Rect | undefined>((resolve) => {
        const node = rescueRef.current;
        if (!node) return resolve(undefined);
        node.measureInWindow((x, y, width, height) => {
            resolve(width > 0 && height > 0 ? { x, y, width, height } : undefined);
        });
    }), []);

    const value = useMemo(() => ({
        offset, barHeight, rescueRef, tutorialActive, setTutorialActive, measureRescue,
    }), [offset, barHeight, setTutorialActive, measureRescue]);

    return <CustomerNavigationContext.Provider value={value}>{children}</CustomerNavigationContext.Provider>;
}

export function useCustomerNavigation() {
    const value = useContext(CustomerNavigationContext);
    if (!value) throw new Error('Customer navigation must be used inside CustomerNavigationProvider');
    return value;
}

/** Each tab keeps its own scroll baseline; the floating bar follows vertical scroll distance. */
export function useCustomerTabScroll() {
    const { offset, barHeight, tutorialActive } = useCustomerNavigation();
    const previousY = useRef<number | null>(null);

    useFocusEffect(useCallback(() => {
        previousY.current = null;
        offset.set(withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System }));
    }, [offset]));

    const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        // Clamp overscroll so bouncing at either edge cannot reverse the bar's direction.
        const maxY = Math.max(0, contentSize.height - layoutMeasurement.height);
        const y = Math.max(0, Math.min(contentOffset.y, maxY));
        const delta = previousY.current === null ? 0 : y - previousY.current;
        previousY.current = y;

        if (tutorialActive.current || y === 0 || maxY === 0) {
            offset.set(0);
            return;
        }
        if (delta !== 0) offset.set(Math.max(0, Math.min(barHeight + 12, offset.get() + delta)));
    }, [barHeight, offset, tutorialActive]);

    return { onScroll, bottomPadding: barHeight + 24 };
}
