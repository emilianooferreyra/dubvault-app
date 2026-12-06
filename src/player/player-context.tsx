import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioStatus } from 'expo-audio';
import { createContext, use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';

import { ApiError, getCollection, getStream, postPlay, type CollectionSummary, type PlayableItem } from '@/lib/api';

// Restarting the track instead of going back happens after this many seconds.
const RESTART_AFTER = 3;

type Queue = {
  // Identifies one playCollection call, so pages fetched for an older queue
  // are not appended to a newer one.
  id: number;
  collection: CollectionSummary;
  items: PlayableItem[];
  // Indexes into items in play order; shuffled when shuffle is on.
  order: number[];
  // Position in order.
  cursor: number;
};

type Player = {
  collection: CollectionSummary | null;
  // Seconds to show on screen: the seek target while a seek settles, 0 while a
  // new track loads, so the bar never jumps back and forth.
  position: number;
  current: PlayableItem | null;
  status: AudioStatus;
  shuffle: boolean;
  // What the user asked for. The controls show this, not the player's own
  // playing flag, which drops to false while a stream buffers or seeks.
  wantsPlay: boolean;
  loading: boolean;
  error: string | null;
  hasNext: boolean;
  // Starts the collection at startIndex, unless that track is already the
  // current one: then playback goes on untouched. Returns whether it started.
  // items are the tracks loaded so far; when nextCursor is set, the rest of the
  // collection is fetched in the background and added to the queue.
  playCollection: (
    collection: CollectionSummary,
    items: PlayableItem[],
    startIndex: number,
    nextCursor?: string | null,
  ) => boolean;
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
  // Read by appendRest, which outlives the render that started it.
  const shuffleRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingSeek, setPendingSeek] = useState<number | null>(null);
  const [wantsPlay, setWantsPlay] = useState(false);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ignores a stream answer that arrives after the user picked another track.
  const loadId = useRef(0);
  const queueId = useRef(0);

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
    setPendingSeek(null);
    setWantsPlay(true);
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
      setWantsPlay(false);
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
    else setWantsPlay(false);
  });
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) onFinish();
    });
    return () => sub.remove();
  }, [player]);

  // Fetches the remaining pages of a collection and appends them to the queue
  // it was started for. New tracks join the play order at the end, shuffled
  // among themselves when shuffle is on.
  const appendRest = async (id: number, collectionId: string, cursor: string) => {
    let next: string | null | undefined = cursor;
    try {
      while (next && id === queueId.current) {
        const page = await getCollection(collectionId, next);
        next = page.next_cursor;
        setQueue((q) => {
          if (!q || q.id !== id) return q;
          const added = page.items.map((_, i) => q.items.length + i);
          return {
            ...q,
            items: [...q.items, ...page.items],
            order: [...q.order, ...(shuffleRef.current ? shuffled(added, added[0]) : added)],
          };
        });
      }
    } catch (e) {
      console.warn('rest of the collection not loaded', e);
    }
  };

  const value: Player = {
    collection: queue?.collection ?? null,
    position: loading ? 0 : (pendingSeek ?? status.currentTime),
    current,
    status,
    shuffle,
    wantsPlay,
    loading,
    error,
    hasNext: !!queue && queue.cursor + 1 < queue.order.length,
    playCollection: (collection, items, startIndex, nextCursor) => {
      if (queue?.collection.id === collection.id && current?.id === items[startIndex]?.id) {
        if (!wantsPlay && !error) {
          setWantsPlay(true);
          player.play();
        }
        return false;
      }
      const all = inOrder(items.length);
      const order = shuffle ? shuffled(all, startIndex) : all;
      const id = ++queueId.current;
      load({ id, collection, items, order, cursor: shuffle ? 0 : startIndex });
      if (nextCursor) appendRest(id, collection.id, nextCursor);
      return true;
    },
    toggle: () => {
      if (!current) return;
      if (error) return go(queue!.cursor);
      if (wantsPlay) {
        setWantsPlay(false);
        player.pause();
      } else {
        setWantsPlay(true);
        player.play();
      }
    },
    next: () => {
      if (queue) go(queue.cursor + 1);
    },
    previous: () => {
      if (!queue) return;
      if (status.currentTime > RESTART_AFTER || queue.cursor === 0) {
        player.seekTo(0);
      } else {
        go(queue.cursor - 1);
      }
    },
    seek: (seconds) => {
      setPendingSeek(seconds);
      if (seekTimer.current) clearTimeout(seekTimer.current);
      player.seekTo(seconds).finally(() => {
        // The status catches up on its next update; until then keep the target.
        seekTimer.current = setTimeout(() => setPendingSeek(null), 600);
      });
    },
    toggleShuffle: () => {
      const on = !shuffle;
      shuffleRef.current = on;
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
