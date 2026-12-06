import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { MiniPlayer } from '@/components/mini-player';
import { PlayerProvider } from '@/player/player-context';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <PlayerProvider>
        <AnimatedSplashOverlay />
        <Stack>
          <Stack.Screen name="index" options={{ title: 'Your Library', headerLargeTitle: true }} />
          <Stack.Screen name="collection/[id]" options={{ title: '', headerBackTitle: 'Library' }} />
          {/* Full screen, not a sheet: the sheet's swipe-down took over drags on the
              seek bar. The player closes with its own swipe on the top part. */}
          <Stack.Screen name="player" options={{ presentation: 'fullScreenModal', headerShown: false }} />
        </Stack>
        <MiniPlayer />
      </PlayerProvider>
    </ThemeProvider>
  );
}

