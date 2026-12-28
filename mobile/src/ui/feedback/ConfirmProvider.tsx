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
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamilies } from '../../constants/typography';
import { FEEDBACK_SURFACES, SEMANTIC_PALETTE } from './tokens';

export type ConfirmVariant = 'warning' | 'danger' | 'info' | 'success';

export interface ConfirmOptions {
  variant?: ConfirmVariant;
  title: string;
  message: string;
  cancelText?: string;
  confirmText?: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

interface ActiveConfirmRequest extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

const SHEET_OFFSCREEN_Y = 360;

let activeConfirmHandler: ConfirmFn | null = null;

export function confirm(options: ConfirmOptions): Promise<boolean> {
  if (!activeConfirmHandler) {
    return Promise.resolve(false);
  }
  return activeConfirmHandler(options);
}

const ConfirmContext = createContext<ConfirmFn>(confirm);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [request, setRequest] = useState<ActiveConfirmRequest | null>(null);
  const queueRef = useRef<ActiveConfirmRequest[]>([]);
  const requestRef = useRef<ActiveConfirmRequest | null>(null);
  const closingRef = useRef(false);

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(SHEET_OFFSCREEN_Y)).current;

  const presentNext = useCallback(
    (next: ActiveConfirmRequest) => {
      closingRef.current = false;
      requestRef.current = next;
      setRequest(next);

      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(SHEET_OFFSCREEN_Y);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(sheetTranslateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 70,
          friction: 12,
        }),
      ]).start();
    },
    [backdropOpacity, sheetTranslateY],
  );

  const finishCurrent = useCallback(
    (accepted: boolean) => {
      const active = requestRef.current;
      if (!active || closingRef.current) return;
      closingRef.current = true;

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: SHEET_OFFSCREEN_Y,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(() => {
        requestRef.current = null;
        setRequest(null);
        closingRef.current = false;
        active.resolve(accepted);

        const queued = queueRef.current.shift();
        if (queued) {
          presentNext(queued);
        }
      });
    },
    [backdropOpacity, presentNext, sheetTranslateY],
  );

  const openConfirm = useCallback<ConfirmFn>(
    (options) =>
      new Promise<boolean>((resolve) => {
        const entry: ActiveConfirmRequest = { ...options, resolve };
        if (requestRef.current) {
          queueRef.current.push(entry);
        } else {
          presentNext(entry);
        }
      }),
    [presentNext],
  );

  useEffect(() => {
    activeConfirmHandler = openConfirm;
    return () => {
      if (activeConfirmHandler === openConfirm) {
        activeConfirmHandler = null;
      }
      if (requestRef.current) {
        requestRef.current.resolve(false);
        requestRef.current = null;
      }
      while (queueRef.current.length > 0) {
        queueRef.current.shift()?.resolve(false);
      }
    };
  }, [openConfirm]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_evt, gesture) => {
          if (gesture.dy > 0) {
            sheetTranslateY.setValue(gesture.dy);
          }
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dy > 70 || gesture.vy > 0.4) {
            finishCurrent(false);
          } else {
            Animated.spring(sheetTranslateY, {
              toValue: 0,
              useNativeDriver: true,
              tension: 75,
              friction: 11,
            }).start();
          }
        },
      }),
    [finishCurrent, sheetTranslateY],
  );

  const variant: ConfirmVariant = request?.variant ?? 'warning';
  const palette = SEMANTIC_PALETTE[variant];
  const iconName = request?.icon ?? palette.defaultIcon;

  return (
    <ConfirmContext.Provider value={openConfirm}>
      {children}
      <Modal
        visible={Boolean(request)}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={() => finishCurrent(false)}
      >
        <View style={styles.modalRoot}>
          <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
            <Pressable
              style={styles.backdropTouch}
              onPress={() => finishCurrent(false)}
              accessibilityRole="button"
              accessibilityLabel="Đóng hộp thoại xác nhận"
            />
          </Animated.View>

          <Animated.View
            {...panResponder.panHandlers}
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(20, insets.bottom + 14),
                transform: [{ translateY: sheetTranslateY }],
              },
            ]}
          >
            <View style={styles.handleBar} />

            <View style={[styles.iconBadge, { backgroundColor: palette.iconBg }]}>
              <Ionicons name={iconName} size={28} color={palette.accent} />
            </View>

            <Text style={styles.title}>{request?.title ?? ''}</Text>
            <Text style={styles.message}>{request?.message ?? ''}</Text>

            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => finishCurrent(false)}
                accessibilityRole="button"
                accessibilityLabel={request?.cancelText ?? 'Hủy'}
                style={({ pressed }) => [
                  styles.btnBase,
                  styles.cancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.cancelBtnText}>{request?.cancelText ?? 'Hủy'}</Text>
              </Pressable>

              <Pressable
                onPress={() => finishCurrent(true)}
                accessibilityRole="button"
                accessibilityLabel={request?.confirmText ?? 'Đồng ý'}
                style={({ pressed }) => [
                  styles.btnBase,
                  { backgroundColor: palette.confirmBg },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.confirmBtnText}>{request?.confirmText ?? 'Đồng ý'}</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: FEEDBACK_SURFACES.backdrop,
  },
  backdropTouch: {
    flex: 1,
  },
  sheet: {
    backgroundColor: FEEDBACK_SURFACES.cardBg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 16,
  },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: FEEDBACK_SURFACES.handleBar,
    marginBottom: 18,
  },
  iconBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 18,
    lineHeight: 24,
    color: FEEDBACK_SURFACES.titleText,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 14,
    lineHeight: 21,
    color: FEEDBACK_SURFACES.bodyText,
    textAlign: 'center',
    paddingHorizontal: 4,
    marginBottom: 22,
  },
  actionsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  btnBase: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  cancelBtn: {
    backgroundColor: FEEDBACK_SURFACES.cancelBg,
  },
  cancelBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: FEEDBACK_SURFACES.cancelText,
  },
  confirmBtnText: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.82,
  },
});
