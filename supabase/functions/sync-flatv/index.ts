import { createClient } from 'npm:@supabase/supabase-js@2';
import { XMLParser, XMLValidator } from 'npm:fast-xml-parser@5.12.1';

import {
  ARCHIVE_PAGE_COUNT,
  archiveIsStale,
  CHANNEL_ID,
  feedRows,
  collectUploads,
  resolveFormat,
  UPLOADS_ID,
  type VideoFormat,
  type VideoRow,
} from './logic.ts';

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const secret = Deno.env.get('SYNC_SECRET');
  if (!secret || req.headers.get('x-sync-secret') !== secret) return json({ error: 'UNAUTHORIZED' }, 401);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const claim = await db.rpc('claim_flatv_sync');
  if (claim.error) return json({ error: 'SYNC_UNAVAILABLE' }, 500);
  if (!claim.data) return json({ cached: true });
  const fetchedAt = new Date().toISOString();
  const apiKey = Deno.env.get('YOUTUBE_API_KEY');
  const source = apiKey ? 'api' : 'feed';
  let calls = 0;
  let pages = 0;
  let refreshedArchive = false;
  const deadline = Date.now() + 50000;
  let lastStatus: number | null = null;
  async function get(url: URL) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('YOUTUBE_TIME_BUDGET_EXCEEDED');
    calls++;
    const response = await fetch(url, { signal: AbortSignal.timeout(Math.min(15000, remaining)) });
    lastStatus = response.status;
    if (!response.ok) throw new Error(`YOUTUBE_HTTP_${response.status}`);
    return response;
  }
  async function youtube(endpoint: string, params: Record<string, string>) {
    const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
    url.search = new URLSearchParams({ ...params, key: apiKey! }).toString();
    return (await get(url)).json();
  }
  try {
    // O feed identifica /shorts/ e /watch, inclusive quando a Data API está habilitada.
    const feedUrl = new URL('https://www.youtube.com/feeds/videos.xml');
    feedUrl.searchParams.set('channel_id', CHANNEL_ID);
    const xml = await (await get(feedUrl)).text();
    if (xml.length > 2_000_000 || /<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) {
      throw new Error('YOUTUBE_INVALID_FEED');
    }
    const feed = feedRows(
      new XMLParser({
        ignoreAttributes: false,
        parseTagValue: false,
        processEntities: true,
        isArray: (name: string) => name === 'entry',
      }).parse(xml),
      fetchedAt
    );
    const formats = new Map(feed.map((row) => [row.youtube_id, row.video_format]));
    let rows: VideoRow[];
    if (apiKey) {
      const state = await db.from('flatv_sync_state').select('archive_synced_at').eq('id', true).single();
      if (state.error) throw new Error('CATALOG_READ_FAILED');
      refreshedArchive = archiveIsStale(state.data.archive_synced_at);
      const collected = await collectUploads(
        {
          playlist: (pageToken) =>
            youtube('playlistItems', {
              part: 'snippet,contentDetails',
              playlistId: UPLOADS_ID,
              maxResults: '50',
              ...(pageToken ? { pageToken } : {}),
            }),
          videos: (ids) =>
            youtube('videos', {
              part: 'snippet,contentDetails,statistics,status,player',
              id: ids.join(','),
              maxWidth: '480',
              maxHeight: '854',
            }),
        },
        fetchedAt,
        refreshedArchive ? ARCHIVE_PAGE_COUNT : 1
      );
      const ids = collected.checkedIds;
      pages = collected.pages;
      rows = collected.rows;
      if (!ids.length) throw new Error('YOUTUBE_EMPTY_PLAYLIST');
      const previous = await db.from('flatv_videos').select('youtube_id,video_format').in('youtube_id', ids);
      if (previous.error) throw new Error('CATALOG_READ_FAILED');
      const known = new Map<string, VideoFormat>(
        (previous.data ?? []).map((r) => [r.youtube_id, r.video_format as VideoFormat])
      );
      rows = rows.map((row) => ({
        ...row,
        video_format: resolveFormat(row.youtube_id, row.duration_sec, formats, known, row.video_format),
      }));
      // Ausência de páginas não consultadas não significa exclusão do vídeo.
      const available = new Set(rows.map((r) => r.youtube_id));
      const removed = ids.filter((id) => !available.has(id));
      if (removed.length) {
        const result = await db.from('flatv_videos').update({ available: false }).in('youtube_id', removed);
        if (result.error) throw new Error('CATALOG_WRITE_FAILED');
      }
    } else {
      rows = feed;
    }
    if (!rows.length) throw new Error('YOUTUBE_EMPTY_CATALOG');
    const saved = await db.from('flatv_videos').upsert(rows, { onConflict: 'youtube_id' });
    if (saved.error) throw new Error('CATALOG_WRITE_FAILED');
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
    const cleanup = await db.from('flatv_videos').delete().lt('fetched_at', cutoff);
    if (cleanup.error) throw new Error('CATALOG_CLEANUP_FAILED');
    const done = await db
      .from('flatv_sync_state')
      .update({
        last_success_at: fetchedAt,
        last_error: null,
        lock_until: null,
        ...(refreshedArchive ? { archive_synced_at: fetchedAt } : {}),
      })
      .eq('id', true);
    if (done.error) throw new Error('SYNC_STATE_FAILED');
    await db.from('sync_log').insert({
      endpoint: 'youtube/flatv',
      params: { source, calls, pages, refreshedArchive, channelId: CHANNEL_ID },
      http_status: lastStatus,
      results: rows.length,
    });
    return json({
      source,
      videos: rows.length,
      pages,
      refreshedArchive,
      shorts: rows.filter((r) => r.video_format === 'short').length,
      longs: rows.filter((r) => r.video_format === 'long').length,
      fetchedAt,
    });
  } catch (error) {
    // Nunca registra URLs/chaves ou o corpo de erros do provedor.
    const message =
      error instanceof Error && /^(YOUTUBE_|CATALOG_|SYNC_)[A-Z_0-9]+$/.test(error.message)
        ? error.message
        : 'YOUTUBE_SYNC_FAILED';
    await db.from('flatv_sync_state').update({ last_error: message, lock_until: null }).eq('id', true);
    await db.from('sync_log').insert({
      endpoint: 'youtube/flatv',
      params: { source, calls, pages, refreshedArchive, channelId: CHANNEL_ID },
      http_status: lastStatus,
      error: message,
    });
    return json({ error: message }, 502);
  }
});
