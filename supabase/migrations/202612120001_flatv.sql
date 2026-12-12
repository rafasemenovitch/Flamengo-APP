-- Metadados públicos do canal oficial. O app nunca dispara a sincronização.
create table public.flatv_videos (
  youtube_id text primary key check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  channel_id text not null check (channel_id = 'UCOa-WaNwQaoyFHLCDk7qKIw'),
  channel_title text not null,
  title text not null,
  description text not null default '',
  thumbnail_url text not null,
  published_at timestamptz not null,
  duration_sec integer check (duration_sec >= 0),
  view_count bigint check (view_count >= 0),
  embeddable boolean,
  available boolean not null default true,
  source text not null check (source in ('feed', 'api')),
  fetched_at timestamptz not null default now()
);
create index flatv_videos_recent on public.flatv_videos (published_at desc) where available;
alter table public.flatv_videos enable row level security;
revoke all on public.flatv_videos from anon, authenticated;
grant select on public.flatv_videos to anon, authenticated;
create policy flatv_public_read on public.flatv_videos for select to anon, authenticated
  using (available and fetched_at > now() - interval '30 days');

create table public.flatv_sync_state (
  id boolean primary key default true check (id),
  lock_until timestamptz,
  last_success_at timestamptz,
  last_error text
);
insert into public.flatv_sync_state (id) values (true);
alter table public.flatv_sync_state enable row level security;
revoke all on public.flatv_sync_state from anon, authenticated;

-- Evita chamadas concorrentes e respeita o cache também fora do Cron.
create function public.claim_flatv_sync() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.flatv_sync_state set lock_until = now() + interval '2 minutes'
  where id and (lock_until is null or lock_until < now())
    and (last_success_at is null or last_success_at < now() - interval '14 minutes');
  return found;
end;
$$;
revoke all on function public.claim_flatv_sync() from public, anon, authenticated;
grant execute on function public.claim_flatv_sync() to service_role;

create function public.call_sync_flatv() returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/sync-flatv',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$;
revoke all on function public.call_sync_flatv() from public, anon, authenticated;
select cron.schedule('flatv-videos', '*/15 * * * *', $$select public.call_sync_flatv()$$);
