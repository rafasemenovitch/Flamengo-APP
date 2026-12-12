export const CHANNEL_ID = 'UCOa-WaNwQaoyFHLCDk7qKIw';
export const UPLOADS_ID = `UU${CHANNEL_ID.slice(2)}`;
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export interface VideoRow {
  youtube_id: string;
  channel_id: string;
  channel_title: string;
  title: string;
  description: string;
  thumbnail_url: string;
  published_at: string;
  duration_sec: number | null;
  view_count: number | null;
  embeddable: boolean | null;
  available: boolean;
  source: 'feed' | 'api';
  fetched_at: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : v ? [v] : []);
const count = (v: unknown): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};

export function durationSeconds(value: unknown): number | null {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(str(value));
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
}

export function safeThumbnail(value: unknown, id: string): string {
  try {
    const url = new URL(str(value));
    if (url.protocol === 'https:' && /^(?:i\d?\.ytimg\.com|img\.youtube\.com)$/.test(url.hostname))
      return url.href;
  } catch {
    /* usa a miniatura oficial pelo ID */
  }
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

function validRow(id: string, channel: string, title: string, published: string) {
  return (
    VIDEO_ID.test(id) && channel === CHANNEL_ID && title.trim() && Number.isFinite(Date.parse(published))
  );
}

/** Recebe o XML já analisado, sem avaliar entidades/HTML. Só aceita o canal autorizado. */
export function feedRows(parsed: unknown, fetchedAt: string): VideoRow[] {
  const feed = obj(obj(parsed).feed);
  return array(feed.entry).flatMap((raw) => {
    const e = obj(raw);
    const id = str(e['yt:videoId']);
    const channel = str(e['yt:channelId']);
    const title = str(e.title);
    const published = str(e.published);
    if (!validRow(id, channel, title, published)) return [];
    const media = obj(e['media:group']);
    return [
      {
        youtube_id: id,
        channel_id: channel,
        channel_title: str(obj(e.author).name) || 'Flamengo TV',
        title,
        description: str(media['media:description']),
        thumbnail_url: safeThumbnail(obj(media['media:thumbnail'])['@_url'], id),
        published_at: new Date(published).toISOString(),
        duration_sec: null,
        view_count: count(obj(obj(media['media:community'])['media:statistics'])['@_views']),
        embeddable: null,
        available: true,
        source: 'feed',
        fetched_at: fetchedAt,
      },
    ];
  });
}

export function playlistIds(payload: unknown): string[] {
  return array(obj(payload).items).flatMap((raw) => {
    const item = obj(raw);
    const snippet = obj(item.snippet);
    const id = str(obj(item.contentDetails).videoId);
    return snippet.channelId === CHANNEL_ID && VIDEO_ID.test(id) ? [id] : [];
  });
}

export function apiRows(payload: unknown, fetchedAt: string): VideoRow[] {
  return array(obj(payload).items).flatMap((raw) => {
    const item = obj(raw);
    const snippet = obj(item.snippet);
    const status = obj(item.status);
    const id = str(item.id);
    const channel = str(snippet.channelId);
    const title = str(snippet.title);
    const published = str(snippet.publishedAt);
    if (
      !validRow(id, channel, title, published) ||
      status.privacyStatus !== 'public' ||
      status.uploadStatus !== 'processed' ||
      snippet.liveBroadcastContent === 'upcoming'
    )
      return [];
    const thumbs = obj(snippet.thumbnails);
    return [
      {
        youtube_id: id,
        channel_id: channel,
        channel_title: str(snippet.channelTitle) || 'Flamengo TV',
        title,
        description: str(snippet.description),
        thumbnail_url: safeThumbnail(obj(thumbs.high ?? thumbs.medium ?? thumbs.default).url, id),
        published_at: new Date(published).toISOString(),
        duration_sec: durationSeconds(obj(item.contentDetails).duration),
        view_count: count(obj(item.statistics).viewCount),
        embeddable: typeof status.embeddable === 'boolean' ? status.embeddable : null,
        available: true,
        source: 'api',
        fetched_at: fetchedAt,
      },
    ];
  });
}
