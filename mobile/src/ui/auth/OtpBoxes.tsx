import { useEffect, useRef, useState, type RefObject } from 'react';
import type { TextInputInstance } from 'react-native';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { AuthPalette } from '../../constants/theme';
import { UI } from '../tokens';
import { useShake } from './useShake';

const BOX_HEIGHT = 60;

/**
 * Six digit boxes driven by ONE real text input that lies invisibly on top of them. That keeps what a segmented
 * field usually breaks: the OS one-time-code suggestion (SMS autofill), paste, and a single focus target for screen
 * readers. The boxes only draw the value; the box about to receive the next digit gets the role-coloured ring.
 */
export function OtpBoxes({
  value,
  onChange,
  length,
  palette,
  error,
  busy,
  inputRef,
  onSubmit,
  shakeKey,
}: {
  value: string;
  onChange: (next: string) => void;
  length: number;
  palette: AuthPalette;
  /** Rejected code: red boxes (plus the message the screen shows next to them). */
  error: boolean;
  busy: boolean;
  inputRef: RefObject<TextInputInstance | null>;
  onSubmit: () => void;
  /** Bump this (e.g. a failed-attempt counter) to replay the shake. 0 = never shake. */
  shakeKey: number;
}) {
  const [focused, setFocused] = useState(false);
  const { style: shakeStyle, shake } = useShake();
  const lastShakeKey = useRef(shakeKey);
  const activeIndex = Math.min(value.length, length - 1);

  useEffect(() => {
    if (shakeKey !== lastShakeKey.current) {
      lastShakeKey.current = shakeKey;
      shake();
    }
  }, [shakeKey, shake]);

  return (
    <Animated.View style={[styles.wrap, shakeStyle]}>
      <View style={styles.row} pointerEvents="none" importantForAccessibility="no-hide-descendants">
        {Array.from({ length }, (_, i) => {
          const digit = value[i];
          const isActive = focused && !busy && i === activeIndex && value.length < length;
          return (
            <View
              key={i}
              style={[
                styles.box,
                digit ? styles.boxFilled : null,
                isActive && { borderColor: palette.cta, backgroundColor: palette.soft },
                error && styles.boxError,
                busy && styles.boxBusy,
              ]}
            >
              {digit ? (
                <Text style={[styles.digit, error && { color: UI.color.dangerText }]} maxFontSizeMultiplier={1.3}>
                  {digit}
                </Text>
              ) : isActive ? (
                <View style={[styles.caret, { backgroundColor: error ? UI.color.dangerText : palette.cta }]} />
              ) : null}
            </View>
          );
        })}
      </View>

      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        maxLength={length}
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        caretHidden
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        editable={!busy}
        selectionColor="transparent"
        accessibilityLabel={`Mã xác thực ${length} số`}
        accessibilityHint="Nhập hoặc dán mã đã gửi qua tin nhắn"
        style={styles.input}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', height: BOX_HEIGHT },
  row: { flexDirection: 'row', gap: 8, height: BOX_HEIGHT },
  box: {
    alignItems: 'center',
    backgroundColor: UI.color.surface,
    borderColor: UI.color.border,
    borderCurve: 'continuous',
    borderRadius: UI.radius.lg - 2,
    borderWidth: 1.5,
    flex: 1,
    justifyContent: 'center',
  },
  boxFilled: { borderColor: '#9CA3AF' },
  boxError: { backgroundColor: UI.color.dangerSoft, borderColor: UI.color.dangerText },
  boxBusy: { opacity: 0.6 },
  digit: { color: UI.color.text, fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  caret: { borderRadius: 1, height: 26, width: 2 },
  // Covers the boxes and is almost transparent (fully transparent inputs are skipped by some Android keyboards).
  input: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, color: 'transparent', fontSize: 1, opacity: 0.02 },
});
