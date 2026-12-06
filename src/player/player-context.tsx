import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioStatus } from 'expo-audio';
import { createContext, use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';

import { ApiError, getCollection, getStream, postPlay, type CollectionSummary, type PlayableItem } from '@/lib/api';

// Restarting the track instead of going back happens after this many seconds.
const RESTART_AFTER = 3;
// Waits between retries of a collection page that failed to load.
const PAGE_RETRY_MS = [1000, 2000, 4000, 8000, 16000];
// Playback counts as having reached a seek target within this many seconds.
const SEEK_REACHED = 1;
// The bar stops showing a seek target that playback never reported reaching.
const SEEK_GIVE_UP_MS = 5000;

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
  // Seconds to show on screen: the seek target while a seek settles, else 0
  // while a new track loads, so the bar never jumps back and forth.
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

function shuffleAll<T>(values: T[]) {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Shuffles indexes but keeps first in front: the track the user picked.
function shuffledFrom(indexes: number[], first: number) {
  return [first, ...shuffleAll(indexes.filter((i) => i !== first))];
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
  // The same queue for code that runs after an await, where state is stale.
  const queueRef = useRef<Queue | null>(null);
  const commit = (q: Queue) => {
    queueRef.current = q;
    setQueue(q);
  };
  // Cursor of the collection pages not in the queue yet; null once complete.
  const rest = useRef<{ id: number; collectionId: string; cursor: string } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  // Queue id whose pages are being fetched, so only one fetch runs per queue.
  const fetching = useRef<number | null>(null);
  // Next was asked for (by the user or because a track ended) past the loaded
  // tracks while more pages were on the way. A pause cancels it.
  const waitingForPage = useRef(false);
  const [shuffle, setShuffle] = useState(false);
  // Read by fetchRest, which outlives the render that started it.
  const shuffleRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingSeek, setPendingSeek] = useState<number | null>(null);
  const [wantsPlay, setWantsPlay] = useState(false);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Where the last seek goes; the bar shows it until playback gets there.
  const seekTarget = useRef<number | null>(null);
  // A seek asked for before the stream loaded; applied once it has.
  const deferredSeek = useRef<number | null>(null);
  // The player holds the current track's stream. False from the moment a
  // track is picked until replace(): until then the status (isLoaded too)
  // still describes the previous track.
  const sourceReady = useRef(false);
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
    waitingForPage.current = false;
    commit(q);
    setError(null);
    setLoading(true);
    setPendingSeek(null);
    seekTarget.current = null;
    deferredSeek.current = null;
    sourceReady.current = false;
    setWantsPlay(true);
    player.pause();
    try {
      const info = await getStream(item.id);
      if (id !== loadId.current) return;
      player.replace({ uri: info.manifest_url });
      sourceReady.current = true;
      player.setActiveForLockScreen(
        true,
        {
          title: item.title,
          artist: item.artist ?? undefined,
          albumTitle: q.collection.title,
          artworkUrl: item.artwork_url ?? q.collection.artwork_url ?? undefined,
        },
        // Next and previous track instead of +/-10 s: on a music queue the
        // lock screen buttons should move between songs. Where the player
        // cannot report track buttons (Android, see patches/), expo-audio
        // falls back to the seek buttons.
        { showNextTrack: true, showPreviousTrack: true, showSeekForward: true, showSeekBackward: true },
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
    const q = queueRef.current;
    if (!q || cursor < 0 || cursor >= q.order.length) return;
    load({ ...q, cursor });
  };

  // Fetches the remaining pages of a collection and appends them to the queue
  // they belong to. New tracks join the play order at the end, all shuffled
  // among themselves when shuffle is on. A failed page is retried with
  // growing waits; if it still fails, the cursor is kept and the fetch starts
  // again the next time the user asks for a track past the loaded ones.
  const fetchRest = async (id: number) => {
    if (fetching.current === id) return;
    fetching.current = id;
    let attempt = 0;
    try {
      while (rest.current?.id === id) {
        const { collectionId, cursor } = rest.current;
        let page;
        try {
          page = await getCollection(collectionId, cursor);
        } catch (e) {
          if (attempt >= PAGE_RETRY_MS.length) {
            console.warn('collection page not loaded; will retry on demand', e);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, PAGE_RETRY_MS[attempt++]));
          continue;
        }
        attempt = 0;
        const q = queueRef.current;
        if (!q || q.id !== id) return;
        const added = page.items.map((_, i) => q.items.length + i);
        const grown = {
          ...q,
          items: [...q.items, ...page.items],
          order: [...q.order, ...(shuffleRef.current ? shuffleAll(added) : added)],
        };
        rest.current = page.next_cursor ? { id, collectionId, cursor: page.next_cursor } : null;
        setHasMore(!!page.next_cursor);
        commit(grown);
        if (waitingForPage.current) {
          waitingForPage.current = false;
          if (grown.cursor + 1 < grown.order.length) load({ ...grown, cursor: grown.cursor + 1 });
        }
      }
    } finally {
      if (fetching.current === id) fetching.current = null;
    }
  };

  const morePending = (q: Queue | null) => !!q && rest.current?.id === q.id;

  // Goes to the next track; at the end of what is loaded, waits for the next
  // page when one is on the way. Returns false at the real end.
  const advance = () => {
    const q = queueRef.current;
    if (!q) return false;
    if (q.cursor + 1 < q.order.length) {
      load({ ...q, cursor: q.cursor + 1 });
      return true;
    }
    if (!morePending(q)) return false;
    waitingForPage.current = true;
    fetchRest(q.id);
    return true;
  };

  // Moves to the next track when one ends, also with the screen off.
  const onFinish = useEffectEvent(() => {
    if (!advance()) setWantsPlay(false);
  });
  // Restarts the track after RESTART_AFTER seconds or on the first track,
  // otherwise goes to the previous one.
  const previous = () => {
    const q = queueRef.current;
    if (!q) return;
    if (status.currentTime > RESTART_AFTER || q.cursor === 0) {
      player.seekTo(0);
    } else {
      go(q.cursor - 1);
    }
  };

  // Lock screen next/previous buttons work like the ones in the app.
  const onRemoteNext = useEffectEvent(() => {
    advance();
  });
  const onRemotePrevious = useEffectEvent(() => previous());
  useEffect(() => {
    const subs = [
      player.addListener('remoteNextTrack', () => onRemoteNext()),
      player.addListener('remotePreviousTrack', () => onRemotePrevious()),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player]);

  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) onFinish();
      if (!s.isLoaded || !sourceReady.current) return;
      if (deferredSeek.current !== null) {
        const to = deferredSeek.current;
        deferredSeek.current = null;
        player.seekTo(to).catch((e) => console.warn('seek', e));
      } else if (seekTarget.current !== null && Math.abs(s.currentTime - seekTarget.current) < SEEK_REACHED) {
        seekTarget.current = null;
        setPendingSeek(null);
      }
    });
    return () => sub.remove();
  }, [player]);

  const value: Player = {
    collection: queue?.collection ?? null,
    position: pendingSeek ?? (loading ? 0 : status.currentTime),
    current,
    status,
    shuffle,
    wantsPlay,
    loading,
    error,
    hasNext: !!queue && (queue.cursor + 1 < queue.order.length || hasMore),
    playCollection: (collection, items, startIndex, nextCursor) => {
      if (queue?.collection.id === collection.id && current?.id === items[startIndex]?.id) {
        if (!wantsPlay && !error) {
          setWantsPlay(true);
          player.play();
        }
        // Pages that failed earlier get another try.
        if (morePending(queue)) fetchRest(queue.id);
        return false;
      }
      const all = inOrder(items.length);
      const order = shuffle ? shuffledFrom(all, startIndex) : all;
      const id = ++queueId.current;
      rest.current = nextCursor ? { id, collectionId: collection.id, cursor: nextCursor } : null;
      setHasMore(!!nextCursor);
      load({ id, collection, items, order, cursor: shuffle ? 0 : startIndex });
      if (nextCursor) fetchRest(id);
      return true;
    },
    toggle: () => {
      if (!current) return;
      if (error) return go(queue!.cursor);
      if (wantsPlay) {
        // Also drops a pending move to a track that is still loading.
        waitingForPage.current = false;
        setWantsPlay(false);
        player.pause();
      } else {
        setWantsPlay(true);
        player.play();
      }
    },
    next: () => {
      advance();
    },
    previous,
    seek: (seconds) => {
      setPendingSeek(seconds);
      seekTarget.current = seconds;
      if (sourceReady.current && status.isLoaded) player.seekTo(seconds).catch((e) => console.warn('seek', e));
      else deferredSeek.current = seconds;
      // The status listener clears the target once playback reaches it; this
      // only covers a status that never arrives (paused, or a failed seek).
      if (seekTimer.current) clearTimeout(seekTimer.current);
      seekTimer.current = setTimeout(() => {
        if (seekTarget.current !== seconds) return;
        seekTarget.current = null;
        setPendingSeek(null);
      }, SEEK_GIVE_UP_MS);
    },
    toggleShuffle: () => {
      const on = !shuffle;
      shuffleRef.current = on;
      setShuffle(on);
      if (!queue) return;
      // Keeps the current track and reorders what comes after it.
      const playing = queue.order[queue.cursor];
      const order = on ? shuffledFrom(inOrder(queue.items.length), playing) : inOrder(queue.items.length);
      commit({ ...queue, order, cursor: order.indexOf(playing) });
    },
  };

  return <PlayerContext value={value}>{children}</PlayerContext>;
}
