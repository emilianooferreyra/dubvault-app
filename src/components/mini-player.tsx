import { usePathname, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/artwork';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePlayer } from '@/player/player-context';

// Height the lists leave free at the bottom so the mini player covers nothing.
export const MINI_PLAYER_SPACE = 88;

// The current track above every screen but the player; tap it to open the player.
export function MiniPlayer() {
  const p = usePlayer();
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  if (!p.current || !p.collection || pathname === '/player') return null;

  const duration = p.current.duration_ms / 1000 || p.status.duration;
  const fraction = duration ? Math.min(1, p.position / duration) : 0;
  const showPause = p.wantsPlay;

  return (
    // On iOS it sits just above the home indicator; Android keeps the full
    // inset so three-button navigation never covers it. It fades in, so it
    // does not pop over the player while that slides away.
    <Animated.View
      entering={FadeIn.duration(250)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: miniPlayerBottom(insets.bottom) }]}>
      <Pressable
        onPress={() => router.push('/player')}
        style={[styles.bar, { backgroundColor: theme.backgroundElement }]}
        accessibilityRole="button"
        accessibilityLabel={`Now playing: ${p.current.title}. Open player`}>
        <Artwork url={p.current.artwork_url ?? p.collection.artwork_url} size={44} />
        <View style={styles.text}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {p.current.title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {p.error ?? p.current.artist ?? ''}
          </ThemedText>
        </View>
        <Pressable onPress={p.toggle} hitSlop={10} style={styles.icon} accessibilityLabel={showPause ? 'Pause' : 'Play'}>
          <SymbolView
            name={showPause ? { ios: 'pause.fill', android: 'pause' } : { ios: 'play.fill', android: 'play_arrow' }}
            size={24}
            tintColor={theme.text}
          />
        </Pressable>
        <Pressable
          onPress={p.next}
          disabled={!p.hasNext}
          hitSlop={10}
          style={[styles.icon, { opacity: p.hasNext ? 1 : 0.3 }]}
          accessibilityLabel="Next">
          <SymbolView name={{ ios: 'forward.fill', android: 'skip_next' }} size={24} tintColor={theme.text} />
        </Pressable>
        <View style={[styles.rail, { backgroundColor: theme.backgroundSelected }]}>
          <View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: theme.text }]} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function miniPlayerBottom(inset: number) {
  return Platform.OS === 'ios' ? Math.max(Spacing.two, inset - Spacing.three) : inset + Spacing.two;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: Spacing.two, right: Spacing.two },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.two,
    paddingRight: Spacing.three,
    borderRadius: Spacing.three,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  text: { flex: 1 },
  icon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  rail: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: 0, height: 2 },
  fill: { height: 2 },
});
