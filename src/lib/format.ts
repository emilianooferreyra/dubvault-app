import type { CollectionSummary } from '@/lib/api';

const TYPE_LABEL = { playlist: 'Playlist', album: 'Album', podcast: 'Podcast' } as const;

// "Playlist · 393 songs", "Album · Nirvana", "Podcast": the second line of a
// library row.
export function collectionLine(c: CollectionSummary) {
  const type = TYPE_LABEL[c.type];
  if (c.type === 'playlist') return `${type} · ${c.item_count} songs`;
  if (c.type === 'album' && c.artist) return `${type} · ${c.artist}`;
  return type;
}

// "Album · 26 Sep 1991": the line under the title on the collection screen.
export function releaseLine(c: CollectionSummary) {
  const type = TYPE_LABEL[c.type];
  if (!c.release_date) return c.type === 'playlist' ? `${type} · ${c.item_count} songs` : type;
  const [y, m, d] = c.release_date.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${type} · ${date}`;
}

// 4:59, 1:02:03
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
