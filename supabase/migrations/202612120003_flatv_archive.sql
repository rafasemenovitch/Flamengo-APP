-- Histórico de uploads: atualização independente da data de publicação do vídeo.
alter table public.flatv_sync_state add column archive_synced_at timestamptz;
