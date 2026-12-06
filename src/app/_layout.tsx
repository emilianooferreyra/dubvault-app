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
          {/* Not a sheet: the sheet's swipe-down took over drags on the seek bar.
              Transparent, so the screen behind shows while the player's own
              swipe on its top part drags it down. */}
          <Stack.Screen
            name="player"
            options={{ presentation: 'transparentModal', animation: 'slide_from_bottom', headerShown: false }}
          />
        </Stack>
        <MiniPlayer />
      </PlayerProvider>
    </ThemeProvider>
  );
}

