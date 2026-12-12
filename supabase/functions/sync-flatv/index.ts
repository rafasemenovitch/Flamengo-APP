import { createClient } from 'npm:@supabase/supabase-js@2';
import { XMLParser, XMLValidator } from 'npm:fast-xml-parser@5.12.1';

import { apiRows, CHANNEL_ID, feedRows, playlistIds, UPLOADS_ID, type VideoRow } from './logic.ts';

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
  let lastStatus: number | null = null;
  async function get(url: URL) {
    calls++;
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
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
    let rows: VideoRow[];
    if (apiKey) {
      const playlist = await youtube('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: UPLOADS_ID,
        maxResults: '50',
      });
      const ids = playlistIds(playlist);
      if (!ids.length) throw new Error('YOUTUBE_EMPTY_PLAYLIST');
      rows = apiRows(
        await youtube('videos', {
          part: 'snippet,contentDetails,statistics,status',
          id: ids.join(','),
        }),
        fetchedAt
      );
      // Não remove o histórico ausente da primeira página; só indisponíveis desta consulta.
      const available = new Set(rows.map((r) => r.youtube_id));
      const removed = ids.filter((id) => !available.has(id));
      if (removed.length) {
        const result = await db.from('flatv_videos').update({ available: false }).in('youtube_id', removed);
        if (result.error) throw new Error('CATALOG_WRITE_FAILED');
      }
    } else {
      const url = new URL('https://www.youtube.com/feeds/videos.xml');
      url.searchParams.set('channel_id', CHANNEL_ID);
      const xml = await (await get(url)).text();
      if (xml.length > 2_000_000 || /<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) {
        throw new Error('YOUTUBE_INVALID_FEED');
      }
      rows = feedRows(
        new XMLParser({
          ignoreAttributes: false,
          parseTagValue: false,
          processEntities: true,
          isArray: (name: string) => name === 'entry',
        }).parse(xml),
        fetchedAt
      );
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
      })
      .eq('id', true);
    if (done.error) throw new Error('SYNC_STATE_FAILED');
    await db
      .from('sync_log')
      .insert({
        endpoint: 'youtube/flatv',
        params: { source, calls, channelId: CHANNEL_ID },
        http_status: lastStatus,
        results: rows.length,
      });
    return json({ source, videos: rows.length, fetchedAt });
  } catch (error) {
    // Nunca registra URLs/chaves ou o corpo de erros do provedor.
    const message =
      error instanceof Error && /^(YOUTUBE_|CATALOG_|SYNC_)[A-Z_0-9]+$/.test(error.message)
        ? error.message
        : 'YOUTUBE_SYNC_FAILED';
    await db.from('flatv_sync_state').update({ last_error: message, lock_until: null }).eq('id', true);
    await db
      .from('sync_log')
      .insert({
        endpoint: 'youtube/flatv',
        params: { source, calls, channelId: CHANNEL_ID },
        http_status: lastStatus,
        error: message,
      });
    return json({ error: message }, 502);
  }
});
