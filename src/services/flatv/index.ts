import AsyncStorage from '@react-native-async-storage/async-storage';

import { requireSupabase } from '@/services/supabase/client';
import { fullSquad } from '@/state/football';
import type { Video } from '@/types/content';
import { FLATV_CHANNEL_ID } from './catalog';
import { createFlaTVServices } from './service';

/** Integração real somente para a FlaTV, independentemente das outras fontes demo. */
export function realFlaTV(legacyVideo: (id: string) => Promise<Video>) {
  return createFlaTVServices({
    storage: AsyncStorage,
    players: fullSquad,
    legacyVideo,
    fetchRows: async () => {
      const { data, error } = await requireSupabase()
        .from('flatv_videos')
        .select(
          'youtube_id,channel_id,channel_title,title,description,thumbnail_url,published_at,duration_sec,view_count,embeddable,available,fetched_at,video_format'
        )
        .eq('channel_id', FLATV_CHANNEL_ID)
        .eq('available', true)
        .order('published_at', { ascending: false })
        .limit(500);
      if (error) throw new Error('FLATV_UNAVAILABLE');
      return data;
    },
  });
}
