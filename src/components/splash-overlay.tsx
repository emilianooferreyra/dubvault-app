import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

// Same color and logo size as the native splash in app.json, so the hand-off
// from the native splash to this overlay cannot be seen.
export const SPLASH_BACKGROUND = '#111111';
const LOGO_SIZE = 120;
const FADE_MS = 450;

const fadeOut = new Keyframe({
  0: { opacity: 1 },
  100: { opacity: 0, easing: Easing.out(Easing.quad) },
});

// Covers the app while the native splash hides, then fades into the Library.
export function SplashOverlay() {
  const [fading, setFading] = useState(false);
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const logo = <Image style={styles.logo} source={require('@/assets/images/splash-icon.png')} />;

  return fading ? (
    <Animated.View
      pointerEvents="none"
      entering={fadeOut.duration(FADE_MS).withCallback((finished) => {
        'worklet';
        if (finished) scheduleOnRN(setVisible, false);
      })}
      style={styles.overlay}>
      {logo}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => setFading(true));
      }}
      style={styles.overlay}>
      {logo}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: SPLASH_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE },
});
