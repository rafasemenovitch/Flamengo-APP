import type { ContentCategory, RecommendedItem, Video, VideoFormat } from '@/types/content';

export const FLATV_CHANNEL_ID = 'UCOa-WaNwQaoyFHLCDk7qKIw';
export const FLATV_CHANNEL_URL = `https://www.youtube.com/channel/${FLATV_CHANNEL_ID}`;
export const youtubeIdIsValid = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);
export const youtubeUrl = (id: string) => {
  if (!youtubeIdIsValid(id)) throw new Error('INVALID_YOUTUBE_ID');
  return `https://www.youtube.com/watch?v=${id}`;
};

export interface CatalogPlayer {
  id: string;
  name: string;
  shortName: string;
}
export interface CatalogRow {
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
  fetched_at: string;
  video_format?: VideoFormat;
}

const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

/** Nomes do elenco carregado pelo app, com limites de palavras (Pedro ≠ Pedrosa). */
export function mentionsPlayer(text: string, player: CatalogPlayer): boolean {
  const full = words(player.name);
  const parts = full.split(' ');
  const aliases = [full, words(player.shortName)];
  if (parts.length > 2) aliases.push(`${parts[0]} ${parts.at(-1)}`);
  const normalized = ` ${words(text)} `;
  return aliases.some((name) => name.length >= 3 && normalized.includes(` ${name} `));
}

function categoryOf(title: string): ContentCategory {
  const t = words(title);
  if (/feminino|meninas da gavea/.test(t)) return 'feminino';
  if (/sub 20|sub 17|sub 15|base|garotos do ninho/.test(t)) return 'base';
  if (/bastidores|resenha|treino|ninho/.test(t)) return 'bastidores';
  if (/gols|gol |melhores momentos|flamengo x| x flamengo|ao vivo|coletiva/.test(t)) return 'jogos';
  if (/entrevista|papo|jogador|atleta/.test(t)) return 'elenco';
  return 'clube';
}

export function readableRows(data: unknown, now = Date.now()): CatalogRow[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (r): r is CatalogRow =>
        !!r &&
        typeof r === 'object' &&
        typeof r.youtube_id === 'string' &&
        youtubeIdIsValid(r.youtube_id) &&
        r.channel_id === FLATV_CHANNEL_ID &&
        r.available === true &&
        typeof r.title === 'string' &&
        r.title.trim().length > 0 &&
        typeof r.description === 'string' &&
        typeof r.channel_title === 'string' &&
        typeof r.thumbnail_url === 'string' &&
        /^https:\/\/(?:i\d?\.ytimg\.com|img\.youtube\.com)\//.test(r.thumbnail_url) &&
        Number.isFinite(Date.parse(r.published_at)) &&
        Date.parse(r.fetched_at) > now - 30 * 86400000
    )
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export function catalogVideo(row: CatalogRow, players: CatalogPlayer[]): Video {
  return {
    id: `youtube-${row.youtube_id}`,
    youtubeId: row.youtube_id,
    title: row.title,
    description: row.description,
    category: categoryOf(row.title),
    publishedAt: row.published_at,
    imageKey: `youtube-${row.youtube_id}`,
    thumbnailUrl: row.thumbnail_url,
    channelTitle: row.channel_title,
    durationSec: row.duration_sec ?? 0,
    views: row.view_count ?? 0,
    embeddable: row.embeddable ?? undefined,
    format: row.video_format ?? 'unknown',
    membersOnly: false,
    playerIds: players.filter((p) => mentionsPlayer(`${row.title}\n${row.description}`, p)).map((p) => p.id),
  };
}

export function recommendVideos(
  videos: Video[],
  players: CatalogPlayer[],
  input: { favoritePlayerIds: string[]; interests: ContentCategory[] }
): RecommendedItem[] {
  const favorites = players.filter((p) => input.favoritePlayerIds.includes(p.id));
  return videos
    .map((video) => {
      const titleHits = favorites.filter((p) => mentionsPlayer(video.title, p));
      const hits = favorites.filter((p) => video.playerIds.includes(p.id));
      return {
        video,
        hits,
        score: titleHits.length * 6 + hits.length * 3 + (input.interests.includes(video.category) ? 1 : 0),
      };
    })
    .sort((a, b) => b.score - a.score || b.video.publishedAt.localeCompare(a.video.publishedAt))
    .slice(0, 6)
    .map(({ video, hits }) => ({
      kind: 'video' as const,
      item: video,
      reason: hits.length
        ? `Porque você segue ${hits.map((p) => p.shortName).join(' e ')}`
        : 'Vídeos recentes da FlaTV',
    }));
}
