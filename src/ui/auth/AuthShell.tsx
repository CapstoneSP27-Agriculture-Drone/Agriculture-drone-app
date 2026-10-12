import { Ionicons } from '@expo/vector-icons';
import { setStatusBarStyle, StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ImageSourcePropType,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AuthPalette } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { Motion } from '../motion';
import { Tap } from '../Tap';
import { UI } from '../tokens';

/**
 * Frame shared by every sign-in screen: a brand-coloured hero with the role logo, and a white sheet that holds the
 * form. The hero carries no text on purpose: white text on the brand orange is only 2.8:1, so the words live on the
 * white sheet where they are readable, and the role is told by the logo, the colour and the chip above the title.
 */
export function AuthShell({
  palette,
  logo,
  onBack,
  compact = false,
  fadeIn = false,
  children,
}: {
  palette: AuthPalette;
  logo: ImageSourcePropType;
  /** Shows a back button on the hero. */
  onBack?: () => void;
  /** Shorter hero for the second step, so the form needs less scrolling. */
  compact?: boolean;
  /** Android cannot fade between native screens at a custom speed, so the screen fades itself in. */
  fadeIn?: boolean;
  children: ReactNode;
}) {
  const layout = useResponsiveLayout();
  const opacity = useSharedValue(fadeIn && Platform.OS === 'android' ? 0 : 1);

  useEffect(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle('auto');
  }, []);

  useEffect(() => {
    if (!(fadeIn && Platform.OS === 'android')) return;
    opacity.set(withTiming(1, { duration: 360, easing: Motion.easeOut, reduceMotion: Motion.reduceMotion }));
  }, [fadeIn, opacity]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const heroPad = compact ? 12 : layout.heroPadding;

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: palette.accent }]}>
      <StatusBar style="light" />
      <Animated.View style={[styles.flex, fadeStyle]}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scroll}
            contentInsetAdjustmentBehavior="never"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.inner, layout.contentStyle]}>
              <View
                style={[
                  styles.hero,
                  {
                    backgroundColor: palette.accent,
                    paddingTop: heroPad,
                    paddingBottom: compact ? 44 : 56,
                    paddingHorizontal: layout.gutter,
                  },
                ]}
              >
                <View style={[styles.orb, { backgroundColor: palette.soft }]} />
                {onBack ? (
                  <Tap
                    onPress={onBack}
                    style={[styles.back, { top: heroPad }]}
                    accessibilityLabel="Quay lại"
                    pressScale={0.92}
                  >
                    <Ionicons name="chevron-back" size={UI.icon.lg} color={UI.color.text} accessible={false} />
                  </Tap>
                ) : null}
                <Image
                  source={logo}
                  style={compact ? styles.logoCompact : styles.logo}
                  resizeMode="contain"
                  accessibilityLabel="Fix&Go"
                />
              </View>

              <View
                style={[
                  styles.sheet,
                  { paddingHorizontal: layout.gutter + 4, paddingBottom: layout.bottomSpace + layout.insets.bottom },
                ]}
              >
                {children}
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { backgroundColor: '#FFFFFF', flexGrow: 1 },
  inner: { alignSelf: 'center', backgroundColor: '#FFFFFF', flexGrow: 1, width: '100%' },
  hero: { alignItems: 'center', overflow: 'hidden', position: 'relative' },
  orb: { borderRadius: 999, height: 250, opacity: 0.12, position: 'absolute', right: -92, top: -102, width: 250 },
  logo: { height: 76, width: 214 },
  logoCompact: { height: 56, width: 170 },
  back: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: UI.radius.pill,
    height: 44,
    justifyContent: 'center',
    left: 12,
    position: 'absolute',
    width: 44,
    zIndex: 2,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderCurve: 'continuous',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    flexGrow: 1,
    marginTop: -28,
    paddingTop: 28,
  },
});
