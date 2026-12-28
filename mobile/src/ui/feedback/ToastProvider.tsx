import { Ionicons } from '@expo/vector-icons';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamilies } from '../../constants/typography';
import { FEEDBACK_SURFACES, SEMANTIC_PALETTE } from './tokens';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastPayload {
  type: ToastType;
  title: string;
  message?: string;
  durationMs?: number;
}

export interface ToastApi {
  show: (payload: ToastPayload) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  dismiss: () => void;
}

const DEFAULT_DURATION_MS = 2800;
const ERROR_DURATION_MS = 3500;
const HIDDEN_TRANSLATE_Y = -120;

let activeToastHandler: ((payload: ToastPayload) => void) | null = null;
let activeDismissHandler: (() => void) | null = null;

export const toast: ToastApi = {
  show: (payload) => {
    activeToastHandler?.(payload);
  },
  success: (title, message) => {
    activeToastHandler?.({ type: 'success', title, message, durationMs: DEFAULT_DURATION_MS });
  },
  error: (title, message) => {
    activeToastHandler?.({ type: 'error', title, message, durationMs: ERROR_DURATION_MS });
  },
  warning: (title, message) => {
    activeToastHandler?.({ type: 'warning', title, message, durationMs: DEFAULT_DURATION_MS });
  },
  info: (title, message) => {
    activeToastHandler?.({ type: 'info', title, message, durationMs: DEFAULT_DURATION_MS });
  },
  dismiss: () => {
    activeDismissHandler?.();
  },
};

const ToastContext = createContext<ToastApi>(toast);

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<(ToastPayload & { id: number }) | null>(null);

  const translateY = useRef(new Animated.Value(HIDDEN_TRANSLATE_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: HIDDEN_TRANSLATE_Y,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setCurrent(null);
      }
    });
  }, [clearTimer, opacity, translateY]);

  const show = useCallback(
    (payload: ToastPayload) => {
      clearTimer();
      seqRef.current += 1;
      const nextId = seqRef.current;
      const duration =
        payload.durationMs ??
        (payload.type === 'error' ? ERROR_DURATION_MS : DEFAULT_DURATION_MS);

      setCurrent({ ...payload, id: nextId });
      translateY.stopAnimation();
      opacity.stopAnimation();
      translateY.setValue(HIDDEN_TRANSLATE_Y);
      opacity.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 75,
          friction: 11,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();

      timerRef.current = setTimeout(() => {
        if (seqRef.current === nextId) {
          dismiss();
        }
      }, duration);
    },
    [clearTimer, dismiss, opacity, translateY],
  );

  useEffect(() => {
    activeToastHandler = show;
    activeDismissHandler = dismiss;
    return () => {
      if (activeToastHandler === show) activeToastHandler = null;
      if (activeDismissHandler === dismiss) activeDismissHandler = null;
      clearTimer();
    };
  }, [show, dismiss, clearTimer]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_evt, gesture) => {
          if (gesture.dy < 0) {
            translateY.setValue(gesture.dy);
          }
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dy < -24 || gesture.vy < -0.3) {
            dismiss();
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              tension: 80,
              friction: 10,
            }).start();
          }
        },
      }),
    [dismiss, translateY],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (title, message) => show({ type: 'success', title, message, durationMs: DEFAULT_DURATION_MS }),
      error: (title, message) => show({ type: 'error', title, message, durationMs: ERROR_DURATION_MS }),
      warning: (title, message) => show({ type: 'warning', title, message, durationMs: DEFAULT_DURATION_MS }),
      info: (title, message) => show({ type: 'info', title, message, durationMs: DEFAULT_DURATION_MS }),
      dismiss,
    }),
    [show, dismiss],
  );

  const palette = current ? SEMANTIC_PALETTE[current.type] : null;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {current && palette ? (
        <View
          pointerEvents="box-none"
          style={[styles.overlay, { top: insets.top + 8 }]}
        >
          <Animated.View
            {...panResponder.panHandlers}
            style={[
              styles.card,
              {
                opacity,
                transform: [{ translateY }],
              },
            ]}
          >
            <Pressable
              onPress={dismiss}
              accessibilityRole="alert"
              accessibilityLabel={`${current.title}${current.message ? `. ${current.message}` : ''}`}
              style={styles.pressableContent}
            >
              <View style={[styles.iconCircle, { backgroundColor: palette.iconBg }]}>
                <Ionicons name={palette.defaultIcon} size={20} color={palette.accent} />
              </View>
              <View style={styles.textWrap}>
                <Text style={styles.title} numberOfLines={1}>
                  {current.title}
                </Text>
                {current.message ? (
                  <Text style={styles.message} numberOfLines={2}>
                    {current.message}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 9999,
    alignItems: 'center',
    paddingHorizontal: '4%',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: FEEDBACK_SURFACES.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: FEEDBACK_SURFACES.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 10,
  },
  pressableContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 14,
    lineHeight: 19,
    color: FEEDBACK_SURFACES.titleText,
  },
  message: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
    color: FEEDBACK_SURFACES.bodyText,
  },
});
