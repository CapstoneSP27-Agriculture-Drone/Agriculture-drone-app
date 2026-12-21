import { useEventListener } from 'expo';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AUTH_BG_VIDEO_SOURCE } from '../authBgSource';

const FALLBACK_BG_COLOR = '#1B3B2B';

interface AuthBackgroundVideoProps {
  source?: VideoSource | null;
}

function ActiveVideoLayer({ source }: { source: VideoSource }) {
  const [hasError, setHasError] = useState(false);

  const player = useVideoPlayer(source, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') {
      setHasError(true);
    }
  });

  useFocusEffect(
    useCallback(() => {
      if (!hasError) {
        player.play();
      }
      return () => {
        player.pause();
      };
    }, [player, hasError])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && !hasError) {
        player.play();
      } else {
        player.pause();
      }
    });
    return () => subscription.remove();
  }, [player, hasError]);

  if (hasError) {
    return null;
  }

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
    />
  );
}

export function AuthBackgroundVideo({ source = AUTH_BG_VIDEO_SOURCE }: AuthBackgroundVideoProps) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.container]} pointerEvents="none">
      {source ? <ActiveVideoLayer source={source} /> : null}
      <LinearGradient
        colors={['rgba(12, 26, 19, 0.56)', 'rgba(18, 36, 26, 0.34)', 'rgba(10, 22, 16, 0.78)']}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: FALLBACK_BG_COLOR,
  },
});
