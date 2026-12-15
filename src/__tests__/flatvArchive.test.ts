import { readableRows, type CatalogRow } from '@/services/flatv/catalog';
import {
  ARCHIVE_PAGE_COUNT,
  archiveIsStale,
  CHANNEL_ID,
  collectUploads,
  formatFromPlayer,
} from '../../supabase/functions/sync-flatv/logic';

const now = Date.UTC(2026, 11, 12, 21);
const time = new Date(now).toISOString();
const id1 = 'abcdefghijk',
  id2 = 'lmnopqrstuv',
  id3 = '12345678901';
const playlistItem = (id: string) => ({
  snippet: { channelId: CHANNEL_ID },
  contentDetails: { videoId: id },
});
const video = (id: string) => ({
  id,
  snippet: { channelId: CHANNEL_ID, title: 'Memória da FlaTV', publishedAt: '2020-01-01T12:00:00Z' },
  status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true },
  contentDetails: { duration: 'PT10M' },
  player: { embedWidth: '480', embedHeight: '270' },
});

describe('histórico de uploads da FlaTV', () => {
  it('percorre as páginas oficiais, deduplica vídeos e preserva suas datas originais', async () => {
    const playlist = jest.fn(async (token?: string) =>
      token
        ? { items: [playlistItem(id2), playlistItem(id3)] }
        : { items: [playlistItem(id1), playlistItem(id2)], nextPageToken: 'page-2' }
    );
    const videos = jest.fn(async (ids: string[]) => ({ items: ids.map(video) }));
    const result = await collectUploads({ playlist, videos }, time, ARCHIVE_PAGE_COUNT);
    expect(playlist.mock.calls).toEqual([[undefined], ['page-2']]);
    expect(result.rows.map((r) => r.youtube_id)).toEqual([id1, id2, id3]);
    expect(result.rows.every((r) => r.published_at.startsWith('2020-01-01') && r.fetched_at === time)).toBe(
      true
    );
    expect(result.pages).toBe(2);
    expect(readableRows(result.rows, now)).toHaveLength(3);
  });
  it('limita a consulta habitual à primeira página e a carga do arquivo a 500 uploads', async () => {
    const playlist = jest.fn(async (token?: string) => ({
      items: [playlistItem(id1)],
      nextPageToken: `${token ?? ''}x`,
    }));
    const videos = async () => ({ items: [video(id1)] });
    expect((await collectUploads({ playlist, videos }, time, 1)).pages).toBe(1);
    playlist.mockClear();
    expect((await collectUploads({ playlist, videos }, time, 100)).pages).toBe(10);
    expect(playlist).toHaveBeenCalledTimes(10);
  });
  it('não consulta IDs de outro canal e distingue vídeos indisponíveis dos não consultados', async () => {
    const videos = jest.fn(async () => ({ items: [video(id1)] }));
    const result = await collectUploads(
      {
        playlist: async () => ({
          items: [
            playlistItem(id1),
            playlistItem(id2),
            { ...playlistItem(id3), snippet: { channelId: 'outro-canal' } },
          ],
        }),
        videos,
      },
      time,
      1
    );
    expect(videos).toHaveBeenCalledWith([id1, id2]);
    expect(result.checkedIds).toEqual([id1, id2]);
    expect(result.rows.map((r) => r.youtube_id)).toEqual([id1]);
  });
  it('interrompe paginação inválida e falhas da API sem fabricar um catálogo vazio', async () => {
    await expect(
      collectUploads({ playlist: async () => ({ error: {} }), videos: async () => ({}) }, time, 10)
    ).rejects.toThrow('YOUTUBE_INVALID_PLAYLIST');
    await expect(
      collectUploads(
        {
          playlist: async () => ({ items: [playlistItem(id1)], nextPageToken: 'repeat' }),
          videos: async () => ({ items: [video(id1)] }),
        },
        time,
        10
      )
    ).rejects.toThrow('YOUTUBE_INVALID_PAGE_TOKEN');
  });
  it('atualiza o histórico a cada seis horas, independentemente da data dos vídeos', () => {
    expect(archiveIsStale(null, now)).toBe(true);
    expect(archiveIsStale(time, now)).toBe(false);
    expect(archiveIsStale(new Date(now - 6 * 3600000).toISOString(), now)).toBe(true);
  });
  it('separa formatos antigos pela proporção oficial, sem tratar todo vídeo curto como Short', () => {
    expect(formatFromPlayer({ embedWidth: '480', embedHeight: '270' }, 60, time)).toBe('long');
    expect(formatFromPlayer({ embedWidth: '480', embedHeight: '854' }, 120, time)).toBe('short');
    expect(formatFromPlayer({ embedWidth: '480', embedHeight: '854' }, 120, '2020-01-01')).toBe('long');
    expect(formatFromPlayer({ embedWidth: '480', embedHeight: '854' }, 30, '2020-01-01')).toBe('short');
    expect(formatFromPlayer({}, 60, time)).toBe('unknown');
    expect(formatFromPlayer({ embedWidth: '0', embedHeight: '0' }, 60, time)).toBe('unknown');
  });
  it('mantém vídeos antigos no cache enquanto os metadados estiverem atualizados', () => {
    const rows = [
      {
        youtube_id: id1,
        channel_id: CHANNEL_ID,
        channel_title: 'Flamengo TV',
        title: 'Arquivo',
        description: '',
        thumbnail_url: `https://i.ytimg.com/vi/${id1}/hqdefault.jpg`,
        published_at: '2010-01-01',
        fetched_at: time,
        available: true,
        video_format: 'long',
      } as CatalogRow,
    ];
    expect(readableRows(rows, now)).toHaveLength(1);
    expect(readableRows([{ ...rows[0], fetched_at: '2020-01-01' }], now)).toHaveLength(0);
  });
});
