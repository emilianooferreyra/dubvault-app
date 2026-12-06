// Client for the dubvault API (github.com/emilianooferreyra/dubvault).
//
// EXPO_PUBLIC_API_URL must be reachable from the phone: on a real device use
// your Mac's IP on the local network, not localhost. Start the API with the
// same address as PUBLIC_BASE_URL, because the media URLs it returns are
// built on it.
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

// Placeholder authentication: the API trusts X-User-ID until real login exists.
const USER_ID = process.env.EXPO_PUBLIC_USER_ID ?? '00000000-0000-0000-0000-000000000001';

export type CollectionType = 'playlist' | 'album' | 'podcast';

export type CollectionSummary = {
  id: string;
  type: CollectionType;
  title: string;
  item_count: number;
  artwork_url: string | null;
  artist: string | null;
  release_date: string | null;
};

export type LibraryItem = {
  collection: CollectionSummary;
  added_at: string;
  last_listened_at: string | null;
};

export type LibrarySort = 'recent' | 'added';

export type LibraryPage = {
  items: LibraryItem[];
  next_cursor: string | null;
};

export type PlayableItem = {
  id: string;
  kind: 'track' | 'episode';
  title: string;
  artist: string | null;
  duration_ms: number;
  position: number;
  // The track's own cover; null (or missing on older APIs) when it has none,
  // and screens fall back to the collection's artwork.
  artwork_url?: string | null;
};

export type CollectionPage = {
  summary: CollectionSummary;
  detail: { description: string; notes: string };
  items: PlayableItem[];
  next_cursor?: string | null;
};

export type StreamInfo = {
  type: 'hls';
  manifest_url: string;
  expires_at: string;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(API_URL + path, { headers: { 'X-User-ID': USER_ID } });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, body?.error?.code ?? 'unknown', body?.error?.message ?? res.statusText);
  }
  return body as T;
}

function query(params: Record<string, string | undefined>) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function getLibrary(sort: LibrarySort, cursor?: string) {
  return getJSON<LibraryPage>(`/me/library${query({ sort, cursor })}`);
}

export function getCollection(id: string, cursor?: string) {
  return getJSON<CollectionPage>(`/collections/${encodeURIComponent(id)}${query({ cursor })}`);
}

// A play is reported when a track starts. event_id makes retries safe:
// the API stores each event once.
export async function postPlay(itemId: string, collectionId: string) {
  const res = await fetch(API_URL + '/me/plays', {
    method: 'POST',
    headers: { 'X-User-ID': USER_ID, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      events: [
        { event_id: uuid(), item_id: itemId, collection_id: collectionId, played_at: new Date().toISOString() },
      ],
    }),
  });
  if (!res.ok) throw new ApiError(res.status, 'play_not_saved', `POST /me/plays: HTTP ${res.status}`);
}

function uuid() {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export function getStream(itemId: string) {
  return getJSON<StreamInfo>(`/items/${encodeURIComponent(itemId)}/stream`);
}
