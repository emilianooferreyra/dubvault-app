import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Artwork } from '@/components/artwork';
import { Spacing } from '@/constants/theme';
import { clock } from '@/lib/format';
import { usePlayer } from '@/player/player-context';

// The player always sits on the blurred cover, so its colors are fixed.
const FG = '#ffffff';
const FG_DIM = 'rgba(255,255,255,0.6)';
const RAIL = 'rgba(255,255,255,0.25)';

// A downward swipe past this distance (points) or speed closes the player.
const CLOSE_DISTANCE = 80;
const CLOSE_VELOCITY = 0.8;

export default function PlayerScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const p = usePlayer();
  // The player follows the finger down, with the screen behind it showing
  // through, and slides away before the route closes. The native dismissal
  // then has nothing left to animate, so there is no second jump.
  const [offset] = useState(() => new Animated.Value(0));
  // The saved close callback asks for the window height when it runs, so a
  // window resized after mount still slides the player fully away.
  const [close] = useState(() => (velocity = 0) => {
    Animated.timing(offset, {
      toValue: Dimensions.get('window').height,
      duration: Math.max(180, 320 - velocity * 60),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) router.back();
    });
  });
  // Swipe down on the top part (header, cover, title) closes the player. The
  // seek bar and the controls below are left alone, so dragging them never
  // closes it by accident.
  const [swipeToClose] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => offset.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_VELOCITY) close(g.vy);
        else Animated.spring(offset, { toValue: 0, bounciness: 4, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () =>
        Animated.spring(offset, { toValue: 0, bounciness: 4, useNativeDriver: true }).start(),
    }),
  );

  if (!p.current || !p.collection) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.dim}>Nothing is playing.</Text>
      </View>
    );
  }

  // The catalog duration is known before the stream loads, so the bar never
  // shows the previous track's length while the next one starts.
  const duration = p.current.duration_ms / 1000 || p.status.duration;
  const cover = Math.min(width - Spacing.four * 2, 420);
  const artwork = p.current.artwork_url ?? p.collection.artwork_url;
  // While a track loads the button already shows pause: the user asked to play.
  const showPause = p.wantsPlay;

  return (
    <Animated.View style={[styles.container, { transform: [{ translateY: offset }] }]}>
      <StatusBar style="light" />
      {artwork ? (
        <Image source={artwork} style={StyleSheet.absoluteFill} blurRadius={60} contentFit="cover" />
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.shade]} />

      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header} {...swipeToClose.panHandlers}>
          <IconButton
            label="Close player"
            icon={{ ios: 'chevron.down', android: 'keyboard_arrow_down' }}
            size={26}
            onPress={() => close()}
          />
          <View style={styles.headerText}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {p.collection.title}
            </Text>
          </View>
          <View style={styles.headerSide} />
        </View>

        <View style={styles.coverBox} {...swipeToClose.panHandlers}>
          <Artwork url={artwork} size={cover} style={styles.cover} />
        </View>

        <View style={styles.meta} {...swipeToClose.panHandlers}>
          <Text style={styles.title} numberOfLines={1}>
            {p.current.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {p.current.artist ?? p.collection.artist ?? ''}
          </Text>
        </View>

        <SeekBar current={p.position} duration={duration} onSeek={p.seek} />

        <View style={styles.transport}>
          <IconButton
            label={p.shuffle ? 'Shuffle on' : 'Shuffle off'}
            icon={{ ios: 'shuffle', android: 'shuffle' }}
            size={22}
            color={p.shuffle ? FG : FG_DIM}
            onPress={p.toggleShuffle}
            dot={p.shuffle}
          />
          <IconButton
            label="Previous"
            icon={{ ios: 'backward.fill', android: 'skip_previous' }}
            size={34}
            onPress={p.previous}
          />
          <Pressable
            onPress={p.toggle}
            style={({ pressed }) => [styles.play, pressed && styles.pressed]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={showPause ? 'Pause' : 'Play'}>
            <SymbolView
              name={showPause ? { ios: 'pause.fill', android: 'pause' } : { ios: 'play.fill', android: 'play_arrow' }}
              size={34}
              tintColor="#000"
            />
          </Pressable>
          <IconButton
            label="Next"
            icon={{ ios: 'forward.fill', android: 'skip_next' }}
            size={34}
            onPress={p.next}
            disabled={!p.hasNext}
          />
          <View style={styles.side} />
        </View>

        {p.error ? <Text style={styles.error}>{p.error}</Text> : null}
      </SafeAreaView>
    </Animated.View>
  );
}

function IconButton({
  label,
  icon,
  size,
  onPress,
  color = FG,
  disabled,
  dot,
}: {
  label: string;
  icon: SymbolViewProps['name'];
  size: number;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  dot?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.side, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }]}>
      <SymbolView name={icon} size={size} tintColor={color} />
      {dot ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

// Touch or drag anywhere on the bar: the time follows the finger and the
// player seeks when it lifts.
function SeekBar({ current, duration, onSeek }: { current: number; duration: number; onSeek: (s: number) => void }) {
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  // Screen x of the bar's left edge, taken when the touch starts. locationX
  // is relative to the view under the finger, so it jumps once the finger
  // leaves the bar; pageX minus this origin does not.
  const origin = useRef(0);

  const at = (e: GestureResponderEvent) =>
    width && duration ? Math.min(1, Math.max(0, (e.nativeEvent.pageX - origin.current) / width)) * duration : 0;

  const shown = dragging ?? current;
  const fraction = duration ? Math.min(1, shown / duration) : 0;
  const thumb = dragging === null ? 12 : 20;

  return (
    <View>
      <View
        style={styles.seekArea}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          origin.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
          setDragging(at(e));
        }}
        onResponderMove={(e) => setDragging(at(e))}
        onResponderRelease={(e) => {
          onSeek(at(e));
          setDragging(null);
        }}
        onResponderTerminate={() => {
          setDragging(null);
        }}>
        <View pointerEvents="none" style={styles.rail}>
          <View style={[styles.fill, { width: fraction * width }]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            { width: thumb, height: thumb, borderRadius: thumb / 2, left: fraction * width - thumb / 2 },
          ]}
        />
      </View>
      <View style={styles.times}>
        <Text style={styles.time}>{clock(shown)}</Text>
        <Text style={styles.time}>-{clock(Math.max(0, duration - shown))}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212', overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  shade: { backgroundColor: 'rgba(0,0,0,0.45)' },
  safe: { flex: 1, paddingHorizontal: Spacing.four, justifyContent: 'space-between', paddingBottom: Spacing.four },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: Spacing.two },
  headerSide: { width: 44 },
  headerText: { flex: 1, alignItems: 'center' },
  headerTitle: { color: FG_DIM, fontSize: 14, fontWeight: 600 },
  coverBox: { alignItems: 'center' },
  cover: {
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  meta: { gap: Spacing.one },
  title: { color: FG, fontSize: 24, fontWeight: 700 },
  artist: { color: FG_DIM, fontSize: 18, fontWeight: 500 },
  seekArea: { height: 28, justifyContent: 'center' },
  rail: { height: 4, borderRadius: 2, backgroundColor: RAIL, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: FG },
  thumb: { position: 'absolute', backgroundColor: FG },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: FG_DIM, fontSize: 12, fontVariant: ['tabular-nums'] },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', bottom: 2, width: 4, height: 4, borderRadius: 2, backgroundColor: FG },
  play: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: FG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.94 }] },
  error: { color: FG_DIM, textAlign: 'center', fontSize: 14 },
  dim: { color: FG_DIM },
});
