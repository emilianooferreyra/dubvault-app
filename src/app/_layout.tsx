import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Pressable, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ThemedText } from '@/components/themed-text';
import { PlayerProvider, usePlayer } from '@/player/player-context';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <PlayerProvider>
        <AnimatedSplashOverlay />
        <Stack screenOptions={{ headerRight: () => <NowPlayingButton /> }}>
          <Stack.Screen name="index" options={{ title: 'Your Library', headerLargeTitle: true }} />
          <Stack.Screen name="collection/[id]" options={{ title: '', headerBackTitle: 'Library' }} />
          <Stack.Screen name="player" options={{ presentation: 'modal', headerShown: false }} />
        </Stack>
      </PlayerProvider>
    </ThemeProvider>
  );
}

// Reopens the player once something is loaded.
function NowPlayingButton() {
  const { current } = usePlayer();
  const router = useRouter();
  if (!current) return null;
  return (
    <Pressable onPress={() => router.push('/player')} hitSlop={8}>
      <ThemedText type="smallBold">Now Playing</ThemedText>
    </Pressable>
  );
}
