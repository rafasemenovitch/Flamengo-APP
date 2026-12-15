import { catalogVideo, type CatalogRow } from '@/services/flatv/catalog';
import { createFlaTVServices } from '@/services/flatv/service';
import { isLongVideo, isShortVideo, nextShortIndex, videoScreen } from '@/utils/video';
import {
  CHANNEL_ID,
  feedRows,
  formatFromLinks,
  resolveFormat,
} from '../../supabase/functions/sync-flatv/logic';

const id = 'abcdefghijk';
const now = Date.UTC(2026, 11, 12, 20);
const time = new Date(now).toISOString();
const link = (href: string) => ({ '@_rel': 'alternate', '@_href': href });
const entry = (href: string) => ({
  'yt:videoId': id,
  'yt:channelId': CHANNEL_ID,
  title: 'Entrevista',
  published: time,
  link: [link(href)],
});
const record = (format: 'short' | 'long' | 'unknown', videoId = id): CatalogRow => ({
  youtube_id: videoId,
  channel_id: CHANNEL_ID,
  channel_title: 'Flamengo TV',
  title: 'Entrevista com Pedro',
  description: '',
  thumbnail_url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  published_at: time,
  duration_sec: null,
  view_count: null,
  embeddable: null,
  available: true,
  fetched_at: time,
  video_format: format,
});

describe('separação real de Shorts e vídeos normais', () => {
  it('usa o link oficial do mesmo vídeo, sem inferir pela miniatura ou pelo título', () => {
    expect(formatFromLinks([link(`https://www.youtube.com/shorts/${id}`)], id)).toBe('short');
    expect(formatFromLinks([link(`https://www.youtube.com/watch?v=${id}`)], id)).toBe('long');
    expect(formatFromLinks([link('https://www.youtube.com/shorts/lmnopqrstuv')], id)).toBe('unknown');
    expect(formatFromLinks([link(`https://example.com/shorts/${id}`)], id)).toBe('unknown');
    expect(formatFromLinks([], id)).toBe('unknown');
  });
  it('guarda o formato no feed mesmo sem informação de duração', () => {
    expect(
      feedRows({ feed: { entry: [entry(`https://www.youtube.com/shorts/${id}`)] } }, time)[0]
    ).toMatchObject({ video_format: 'short', duration_sec: null });
    expect(
      feedRows({ feed: { entry: [entry(`https://www.youtube.com/watch?v=${id}`)] } }, time)[0]
    ).toMatchObject({ video_format: 'long', duration_sec: null });
  });
  it('preserva formatos já conhecidos fora da janela do feed; não confunde vídeo curto horizontal com Short', () => {
    expect(resolveFormat(id, 120, new Map(), new Map())).toBe('unknown');
    expect(resolveFormat(id, 181, new Map(), new Map())).toBe('long');
    expect(resolveFormat(id, null, new Map(), new Map([[id, 'short']]))).toBe('short');
    expect(resolveFormat(id, 60, new Map([[id, 'long']]), new Map([[id, 'short']]))).toBe('long');
  });
  it('leva Shorts à tela própria e mantém formatos desconhecidos fora das duas coleções', () => {
    const short = catalogVideo(record('short'), []),
      long = catalogVideo(record('long'), []),
      unknown = catalogVideo(record('unknown'), []);
    expect([short, long, unknown].filter(isShortVideo)).toEqual([short]);
    expect([short, long, unknown].filter(isLongVideo)).toEqual([long]);
    expect(videoScreen(short)).toBe('ShortVideo');
    expect(videoScreen(long)).toBe('VideoDetail');
  });
  it('recomenda somente longos, mesmo que o favorito seja mencionado em Shorts mais recentes', async () => {
    const service = createFlaTVServices({
      now: () => now,
      players: () => [{ id: 'p', name: 'Pedro', shortName: 'Pedro' }],
      storage: { getItem: async () => null, setItem: async () => undefined },
      fetchRows: async () => [
        record('short'),
        record('long', 'lmnopqrstuv'),
        record('unknown', '12345678901'),
      ],
    });
    const recommendations = await service.recommendations.getForYou({
      favoritePlayerIds: ['p'],
      interests: [],
    });
    expect(recommendations).toHaveLength(1);
    expect(recommendations[0]?.item).toMatchObject({ format: 'long', youtubeId: 'lmnopqrstuv' });
    expect(recommendations[0]?.reason).toContain('Pedro');
  });
  it('avança e volta na sequência respeitando início, fim e lista vazia', () => {
    expect(nextShortIndex(1, 1, 4)).toBe(2);
    expect(nextShortIndex(1, -1, 4)).toBe(0);
    expect(nextShortIndex(0, -1, 4)).toBe(0);
    expect(nextShortIndex(3, 1, 4)).toBe(3);
    expect(nextShortIndex(0, 1, 0)).toBe(0);
  });
});
