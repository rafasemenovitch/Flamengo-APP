-- Formato do vídeo indicado pelo link oficial do feed, não pela proporção da miniatura.
alter table public.flatv_videos add column video_format text not null default 'unknown'
  check (video_format in ('short', 'long', 'unknown'));
create index flatv_videos_format_recent on public.flatv_videos (video_format, published_at desc)
  where available;
