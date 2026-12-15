export const CHANNEL_ID = 'UCOa-WaNwQaoyFHLCDk7qKIw';
export const UPLOADS_ID = `UU${CHANNEL_ID.slice(2)}`;
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export type VideoFormat = 'short' | 'long' | 'unknown';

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
  video_format: VideoFormat;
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

/** Usa apenas o link alternativo oficial e o mesmo ID; duração curta não prova que é Short. */
export function formatFromLinks(links: unknown, id: string): VideoFormat {
  for (const raw of array(links)) {
    const link = obj(raw);
    if (link['@_rel'] !== 'alternate') continue;
    try {
      const url = new URL(str(link['@_href']));
      if (url.protocol !== 'https:' || !['www.youtube.com', 'youtube.com'].includes(url.hostname)) continue;
      if (url.pathname === `/shorts/${id}`) return 'short';
      if (url.pathname === '/watch' && url.searchParams.get('v') === id) return 'long';
    } catch {
      /* formato não informado */
    }
  }
  return 'unknown';
}

export function resolveFormat(
  id: string,
  duration: number | null,
  feed: Map<string, VideoFormat>,
  previous: Map<string, VideoFormat>,
  fromApi: VideoFormat = 'unknown'
): VideoFormat {
  const fresh = feed.get(id);
  if (fresh && fresh !== 'unknown') return fresh;
  if (fromApi !== 'unknown') return fromApi;
  // Shorts têm no máximo 3 minutos. Vídeos menores não são classificados pela duração.
  if (duration !== null && duration > 180) return 'long';
  return previous.get(id) ?? 'unknown';
}

/** A API só fornece embedWidth/Height quando conhece a proporção original e se pede maxWidth. */
export function formatFromPlayer(player: unknown, duration: number | null, publishedAt: string): VideoFormat {
  const p = obj(player);
  const width = count(p.embedWidth),
    height = count(p.embedHeight);
  if (!width || !height) return 'unknown';
  if (width > height) return 'long';
  if (duration === null || duration <= 0) return 'unknown';
  const limit = Date.parse(publishedAt) >= Date.parse('2024-10-15T00:00:00Z') ? 180 : 60;
  return duration <= limit ? 'short' : 'long';
}

export const ARCHIVE_PAGE_COUNT = 10; // Até 500 uploads, 50 por página oficial.
export function archiveIsStale(lastSuccess: string | null, now = Date.now()): boolean {
  return (
    !lastSuccess || !Number.isFinite(Date.parse(lastSuccess)) || now - Date.parse(lastSuccess) >= 6 * 3600000
  );
}

/** Percorre a playlist de uploads, sem search.list e sem consultar fontes fora do canal oficial. */
export async function collectUploads(
  api: {
    playlist: (pageToken?: string) => Promise<unknown>;
    videos: (ids: string[]) => Promise<unknown>;
  },
  fetchedAt: string,
  pageLimit: number
) {
  const rows = new Map<string, VideoRow>();
  const checkedIds = new Set<string>();
  const visited = new Set<string>();
  let pageToken: string | undefined;
  let pages = 0;
  for (let page = 0; page < Math.max(1, Math.min(ARCHIVE_PAGE_COUNT, pageLimit)); page++) {
    const payload = obj(await api.playlist(pageToken));
    if (!Array.isArray(payload.items)) throw new Error('YOUTUBE_INVALID_PLAYLIST');
    const ids = [...new Set(playlistIds(payload))];
    ids.forEach((id) => checkedIds.add(id));
    if (ids.length) {
      const data = obj(await api.videos(ids));
      if (!Array.isArray(data.items)) throw new Error('YOUTUBE_INVALID_VIDEOS');
      apiRows(data, fetchedAt).forEach((row) => rows.set(row.youtube_id, row));
    }
    pages++;
    const next = str(payload.nextPageToken);
    if (!next) break;
    if (next.length > 2048 || visited.has(next)) throw new Error('YOUTUBE_INVALID_PAGE_TOKEN');
    visited.add(next);
    pageToken = next;
  }
  return { rows: [...rows.values()], checkedIds: [...checkedIds], pages };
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
        video_format: formatFromLinks(e.link, id),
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
    const duration = durationSeconds(obj(item.contentDetails).duration);
    return [
      {
        youtube_id: id,
        channel_id: channel,
        channel_title: str(snippet.channelTitle) || 'Flamengo TV',
        title,
        description: str(snippet.description),
        thumbnail_url: safeThumbnail(obj(thumbs.high ?? thumbs.medium ?? thumbs.default).url, id),
        published_at: new Date(published).toISOString(),
        duration_sec: duration,
        view_count: count(obj(item.statistics).viewCount),
        embeddable: typeof status.embeddable === 'boolean' ? status.embeddable : null,
        available: true,
        source: 'api',
        fetched_at: fetchedAt,
        video_format: formatFromPlayer(item.player, duration, published),
      },
    ];
  });
}
