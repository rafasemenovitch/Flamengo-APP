import type { FlaTVService, RecommendationService } from '@/services/adapters/ContentService';
import type { Video } from '@/types/content';
import { catalogVideo, readableRows, recommendVideos, type CatalogPlayer, type CatalogRow } from './catalog';

interface Dependencies {
  fetchRows: () => Promise<unknown>;
  players: () => CatalogPlayer[];
  storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<unknown>;
  };
  now?: () => number;
  legacyVideo?: (id: string) => Promise<Video>;
}
const CACHE_KEY = '@flamengo/flatv-v2';

/** Cache compartilhado entre Home, catálogo e recomendações; nunca chama o provedor. */
export function createFlaTVServices(deps: Dependencies): {
  flatv: FlaTVService;
  recommendations: RecommendationService;
} {
  const now = deps.now ?? Date.now;
  let cache: CatalogRow[] | undefined;
  let checkedAt = -Infinity;
  let pending: Promise<CatalogRow[]> | undefined;
  async function load(): Promise<CatalogRow[]> {
    if (cache && now() - checkedAt < 60000) return readableRows(cache, now());
    if (pending) return pending;
    pending = (async () => {
      try {
        const rows = readableRows(await deps.fetchRows(), now());
        cache = rows;
        checkedAt = now();
        try {
          await deps.storage.setItem(CACHE_KEY, JSON.stringify(rows));
        } catch {
          /* armazenamento opcional */
        }
        return rows;
      } catch (error) {
        if (!cache) {
          try {
            cache = readableRows(JSON.parse((await deps.storage.getItem(CACHE_KEY)) ?? '[]'), now());
          } catch {
            /* cache ausente/corrompido */
          }
        }
        const valid = readableRows(cache, now());
        if (valid.length) return valid;
        throw error;
      }
    })();
    try {
      return await pending;
    } finally {
      pending = undefined;
    }
  }
  const videos = async () => (await load()).map((row) => catalogVideo(row, deps.players()));
  return {
    flatv: {
      getFeatured: async (limit = 6) => (await videos()).slice(0, limit),
      getVideos: async (category) => (await videos()).filter((v) => !category || v.category === category),
      getVideo: async (id) => {
        if (!id.startsWith('youtube-') && deps.legacyVideo) return deps.legacyVideo(id);
        const video = (await videos()).find((v) => v.id === id);
        if (!video) throw new Error('VIDEO_NOT_AVAILABLE');
        return video;
      },
    },
    recommendations: {
      getForYou: async (input) =>
        recommendVideos(
          (await videos()).filter((v) => v.format === 'long'),
          deps.players(),
          input
        ),
    },
  };
}
