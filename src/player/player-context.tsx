import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioStatus } from 'expo-audio';
import { createContext, use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';

import { ApiError, getStream, postPlay, type CollectionSummary, type PlayableItem } from '@/lib/api';

// Restarting the track instead of going back happens after this many seconds.
const RESTART_AFTER = 3;

type Queue = {
  collection: CollectionSummary;
  items: PlayableItem[];
  // Indexes into items in play order; shuffled when shuffle is on.
  order: number[];
  // Position in order.
  cursor: number;
};

type Player = {
  collection: CollectionSummary | null;
  current: PlayableItem | null;
  status: AudioStatus;
  shuffle: boolean;
  loading: boolean;
  error: string | null;
  hasNext: boolean;
  playCollection: (collection: CollectionSummary, items: PlayableItem[], startIndex: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
};

const PlayerContext = createContext<Player | null>(null);

export function usePlayer() {
  const player = use(PlayerContext);
  if (!player) throw new Error('usePlayer must be used inside PlayerProvider');
  return player;
}

function shuffled(indexes: number[], first: number) {
  const rest = indexes.filter((i) => i !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [first, ...rest];
}

function inOrder(count: number) {
  return Array.from({ length: count }, (_, i) => i);
}

// One audio player for the whole app, so playback goes on while the user
// browses the library and with the screen off.
export function PlayerProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ignores a stream answer that arrives after the user picked another track.
  const loadId = useRef(0);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      // Lock screen controls need the app to own the audio session.
      interruptionMode: 'doNotMix',
    }).catch((e) => console.warn('audio mode', e));
  }, []);

  const current = queue ? queue.items[queue.order[queue.cursor]] : null;

  const load = async (q: Queue) => {
    const id = ++loadId.current;
    const item = q.items[q.order[q.cursor]];
    setQueue(q);
    setError(null);
    setLoading(true);
    player.pause();
    try {
      const info = await getStream(item.id);
      if (id !== loadId.current) return;
      player.replace({ uri: info.manifest_url });
      player.setActiveForLockScreen(
        true,
        {
          title: item.title,
          artist: item.artist ?? undefined,
          albumTitle: q.collection.title,
          artworkUrl: q.collection.artwork_url ?? undefined,
        },
        { showSeekForward: true, showSeekBackward: true },
      );
      player.play();
      postPlay(item.id, q.collection.id).catch((e) => console.warn('play not reported', e));
    } catch (e) {
      if (id !== loadId.current) return;
      setError(
        e instanceof ApiError && e.status === 404 ? 'This track has no audio yet.' : `Could not play: ${String(e)}`,
      );
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  };

  const go = (cursor: number) => {
    if (!queue || cursor < 0 || cursor >= queue.order.length) return;
    load({ ...queue, cursor });
  };

  // Moves to the next track when one ends, also with the screen off.
  const onFinish = useEffectEvent(() => {
    if (queue && queue.cursor + 1 < queue.order.length) load({ ...queue, cursor: queue.cursor + 1 });
  });
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) onFinish();
    });
    return () => sub.remove();
  }, [player]);

  const value: Player = {
    collection: queue?.collection ?? null,
    current,
    status,
    shuffle,
    loading,
    error,
    hasNext: !!queue && queue.cursor + 1 < queue.order.length,
    playCollection: (collection, items, startIndex) => {
      const all = inOrder(items.length);
      const order = shuffle ? shuffled(all, startIndex) : all;
      load({ collection, items, order, cursor: shuffle ? 0 : startIndex });
    },
    toggle: () => {
      if (!current) return;
      if (error) return go(queue!.cursor);
      if (status.playing) player.pause();
      else player.play();
    },
    next: () => queue && go(queue.cursor + 1),
    previous: () => {
      if (!queue) return;
      if (status.currentTime > RESTART_AFTER || queue.cursor === 0) {
        player.seekTo(0);
      } else {
        go(queue.cursor - 1);
      }
    },
    seek: (seconds) => {
      player.seekTo(seconds);
    },
    toggleShuffle: () => {
      const on = !shuffle;
      setShuffle(on);
      if (!queue) return;
      // Keeps the current track and reorders what comes after it.
      const playing = queue.order[queue.cursor];
      const order = on ? shuffled(inOrder(queue.items.length), playing) : inOrder(queue.items.length);
      setQueue({ ...queue, order, cursor: order.indexOf(playing) });
    },
  };

  return <PlayerContext value={value}>{children}</PlayerContext>;
}
