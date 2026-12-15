import { XMLParser } from 'fast-xml-parser';

import {
  catalogVideo,
  FLATV_CHANNEL_ID,
  mentionsPlayer,
  readableRows,
  recommendVideos,
  youtubeUrl,
  type CatalogRow,
} from '@/services/flatv/catalog';
import { createFlaTVServices } from '@/services/flatv/service';
import { youtubePlayerHtml } from '@/features/content/youtubeEmbed';
import { apiRows, durationSeconds, feedRows, playlistIds } from '../../supabase/functions/sync-flatv/logic';

const now = Date.UTC(2026, 11, 12, 18);
const fetchedAt = new Date(now).toISOString();
const player = { id: 'favorite', name: 'Giorgian de Arrascaeta', shortName: 'Arrascaeta' };
const row = (overrides: Partial<CatalogRow> = {}): CatalogRow => ({
  youtube_id: 'abcdefghijk',
  channel_id: FLATV_CHANNEL_ID,
  channel_title: 'Flamengo TV',
  title: 'Treino no Ninho',
  description: '',
  thumbnail_url: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  published_at: fetchedAt,
  fetched_at: fetchedAt,
  duration_sec: null,
  view_count: null,
  embeddable: null,
  available: true,
  video_format: 'long',
  ...overrides,
});

describe('metadados oficiais da FlaTV', () => {
  it('lê o feed oficial sem transformar títulos em HTML ou inventar duração', () => {
    const xml = `<feed><entry><yt:videoId>abcdefghijk</yt:videoId><yt:channelId>${FLATV_CHANNEL_ID}</yt:channelId>
      <title>ARRASCAETA &amp; PEDRO</title><published>${fetchedAt}</published><author><name>Flamengo TV</name></author>
      <media:group><media:thumbnail url="https://i1.ytimg.com/vi/abcdefghijk/hqdefault.jpg"/>
      <media:description>Entrevista</media:description><media:community><media:statistics views="42"/>
      </media:community></media:group></entry></feed>`;
    const rows = feedRows(
      new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml),
      fetchedAt
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      title: 'ARRASCAETA & PEDRO',
      duration_sec: null,
      view_count: 42,
      source: 'feed',
    });
    expect(
      feedRows({ feed: { entry: { 'yt:videoId': 'abcdefghijk', 'yt:channelId': 'outro' } } }, fetchedAt)
    ).toEqual([]);
  });
  it('filtra API por canal, disponibilidade e estreia, preservando bloqueio de incorporação', () => {
    const item = {
      id: 'abcdefghijk',
      snippet: { channelId: FLATV_CHANNEL_ID, title: 'Entrevista', publishedAt: fetchedAt },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: false },
      contentDetails: { duration: 'PT1H2M3S' },
      statistics: { viewCount: '1234' },
    };
    expect(apiRows({ items: [item] }, fetchedAt)[0]).toMatchObject({
      duration_sec: 3723,
      embeddable: false,
      view_count: 1234,
    });
    expect(apiRows({ items: [{ ...item, status: { privacyStatus: 'private' } }] }, fetchedAt)).toEqual([]);
    expect(
      apiRows(
        { items: [{ ...item, snippet: { ...item.snippet, liveBroadcastContent: 'upcoming' } }] },
        fetchedAt
      )
    ).toEqual([]);
    expect(
      playlistIds({
        items: [{ snippet: { channelId: FLATV_CHANNEL_ID }, contentDetails: { videoId: 'abcdefghijk' } }],
      })
    ).toEqual(['abcdefghijk']);
    expect(durationSeconds('ao vivo')).toBeNull();
  });
  it('rejeita fontes externas, conteúdo expirado e links inválidos', () => {
    expect(
      readableRows(
        [
          row(),
          row({ fetched_at: '2026-01-01' }),
          row({ thumbnail_url: 'https://example.org/x' }),
          row({ available: false }),
        ],
        now
      )
    ).toHaveLength(1);
    expect(() => youtubeUrl('<script>')).toThrow();
    expect(youtubeUrl('abcdefghijk')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
    expect(youtubePlayerHtml('abcdefghijk', 'https://com.example.flamengoapp/')).toContain(
      'https://www.youtube.com/iframe_api'
    );
    expect(() => youtubePlayerHtml('</script>', 'https://app.test')).toThrow();
  });
});

describe('recomendações por perfil', () => {
  it('reconhece nomes e acentos inteiros, sem falsos positivos por substring', () => {
    expect(mentionsPlayer('GOL DE ARRASCAETA!', player)).toBe(true);
    expect(mentionsPlayer('PEDROSA NA ENTREVISTA', { id: 'p', name: 'Pedro', shortName: 'Pedro' })).toBe(
      false
    );
    expect(mentionsPlayer('Giorgian Arrascaeta', player)).toBe(true);
  });
  it('prioriza os favoritos de cada pessoa, mantendo ordem recente sem correspondências', () => {
    const pedro = { id: 'pedro', name: 'Pedro', shortName: 'Pedro' };
    const players = [player, pedro];
    const items = [
      catalogVideo(row(), players),
      catalogVideo(
        row({
          youtube_id: 'lmnopqrstuv',
          title: 'Entrevista com Arrascaeta',
          published_at: '2026-12-11T18:00:00Z',
        }),
        players
      ),
      catalogVideo(
        row({ youtube_id: '12345678901', title: 'Gol de Pedro', published_at: '2026-12-10T18:00:00Z' }),
        players
      ),
    ];
    expect(
      recommendVideos(items, players, { favoritePlayerIds: [player.id], interests: [] })[0]?.item.title
    ).toContain('Arrascaeta');
    expect(
      recommendVideos(items, players, { favoritePlayerIds: [pedro.id], interests: [] })[0]?.item.title
    ).toContain('Pedro');
    expect(recommendVideos(items, players, { favoritePlayerIds: [], interests: [] })[0]?.reason).toBe(
      'Vídeos recentes da FlaTV'
    );
    expect(items[0]?.title).toBe('Treino no Ninho');
  });
});

describe('catálogo compartilhado no app', () => {
  const storage = () => ({
    getItem: jest.fn(async () => null as string | null),
    setItem: jest.fn(async () => undefined),
  });
  it('deduplica leituras simultâneas, ordena os recentes e só recomenda vídeos reais', async () => {
    const fetchRows = jest.fn(async () => [
      row({ title: 'Antigo', published_at: '2026-12-11T18:00:00Z' }),
      row({ youtube_id: 'lmnopqrstuv', title: 'Novo' }),
    ]);
    const service = createFlaTVServices({ fetchRows, storage: storage(), players: () => [], now: () => now });
    const [latest, recommendations] = await Promise.all([
      service.flatv.getFeatured(1),
      service.recommendations.getForYou({ favoritePlayerIds: [], interests: [] }),
    ]);
    expect(fetchRows).toHaveBeenCalledTimes(1);
    expect(latest.map((v) => v.title)).toEqual(['Novo']);
    expect(recommendations.every((r) => r.kind === 'video' && !!r.item.youtubeId)).toBe(true);
  });
  it('usa apenas cache real ainda válido quando a rede falha; nunca substitui por vídeos demo', async () => {
    const s = storage();
    s.getItem.mockResolvedValue(JSON.stringify([row()]));
    const offline = jest.fn(async () => {
      throw new Error('OFFLINE');
    });
    const service = createFlaTVServices({
      fetchRows: offline,
      storage: s,
      players: () => [],
      now: () => now,
    });
    expect(await service.flatv.getVideos()).toHaveLength(1);
    const expired = storage();
    expired.getItem.mockResolvedValue(JSON.stringify([row({ fetched_at: '2026-01-01' })]));
    await expect(
      createFlaTVServices({
        fetchRows: offline,
        storage: expired,
        players: () => [],
        now: () => now,
      }).flatv.getVideos()
    ).rejects.toThrow('OFFLINE');
  });
});
