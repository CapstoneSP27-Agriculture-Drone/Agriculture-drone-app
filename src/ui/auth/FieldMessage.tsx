import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Motion } from '../motion';
import { UI } from '../tokens';

type Kind = 'hint' | 'error' | 'success';

const TONE: Record<Kind, { color: string; icon?: keyof typeof Ionicons.glyphMap }> = {
  hint: { color: UI.color.textMuted },
  error: { color: UI.color.dangerText, icon: 'alert-circle' },
  success: { color: UI.color.success, icon: 'checkmark-circle' },
};

/**
 * One line of help under a field. An error sits next to the field it belongs to (not in a toast at the top of the
 * screen), carries an icon so it never relies on colour alone, and is announced by screen readers when it appears.
 */
export function FieldMessage({ kind = 'hint', children }: { kind?: Kind; children: string }) {
  const tone = TONE[kind];
  const content = (
    <View style={styles.row}>
      {tone.icon ? <Ionicons name={tone.icon} size={UI.icon.md - 2} color={tone.color} accessible={false} /> : null}
      <Text style={[styles.text, { color: tone.color }]} maxFontSizeMultiplier={1.4}>
        {children}
      </Text>
    </View>
  );

  if (kind === 'hint') return content;
  return (
    <Animated.View
      key={children}
      entering={FadeIn.duration(Motion.duration.enter - 60).reduceMotion(Motion.reduceMotion)}
      accessibilityRole={kind === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion={kind === 'error' ? 'assertive' : 'polite'}
    >
      {content}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: 6 },
  text: { flex: 1, fontSize: 13, lineHeight: 18 },
});
