# FlaTV: vídeos oficiais

Somente vídeos foram integrados. Notícias, Instagram e API de futebol mantêm as fontes e a estrutura existentes.

## Fluxo

YouTube oficial → `sync-flatv` (Cron de 15 minutos) → `flatv_videos` no Supabase → app.
O canal autorizado é `UCOa-WaNwQaoyFHLCDk7qKIw` (`@flamengo`, atualmente Flamengo TV).
O app não chama a API de metadados nem dispara sincronizações ao abrir telas. O player, os anúncios e a reprodução são do YouTube.

Sem `YOUTUBE_API_KEY`, a função lê o feed Atom oficial do canal: os 15 uploads mais recentes por consulta, acumulados no banco. A duração não vem nesse feed e fica oculta. Para ativar a Data API v3, habilite **YouTube Data API v3** no Google Cloud, crie uma chave restrita a essa API e salve-a no segredo **YOUTUBE_API_KEY** da Edge Function. Nunca use `EXPO_PUBLIC_` para essa chave. Não é necessário alterar o app: a sincronização passa a consultar a playlist oficial de uploads (até 50 itens), com duração e disponibilidade de incorporação. Não usa `search.list`.

Metadados sem atualização são removidos após 30 dias; RLS e cache local respeitam o mesmo prazo. Conteúdo indisponível não é substituído por demonstrações. Se a consulta falhar, o último catálogo real ainda válido pode aparecer offline.

## Instalação no projeto Supabase

Aplicar `202612120001_flatv.sql` e implantar `sync-flatv` com `--no-verify-jwt`. A função exige `x-sync-secret` e reutiliza `SYNC_SECRET` existente. O Cron reutiliza os segredos `project_url` e `sync_secret` do Vault, sem mudar os jobs de futebol. Invocar `public.call_sync_flatv()` uma vez para carregar o catálogo inicial. A função bloqueia execuções concorrentes e respeita cache de 14 minutos. Registro em `sync_log` com endpoint `youtube/flatv`, sem chaves nem URLs privadas.

Anon e usuários autenticados só podem ler vídeos disponíveis. Escritas e controle da sincronização são exclusivos do servidor. O catálogo não armazena favoritos ou dados de perfis.

## App

- Home: faixa horizontal com os seis mais recentes, ordenados pela publicação original.
- Para você: apenas vídeos reais, com prioridade para menções a favoritos no título, depois descrição, interesses e data. Nomes vêm do elenco já carregado pelo app. Sem correspondência, mostra recentes sem alegar personalização inexistente.
- Miniaturas e títulos originais nos componentes existentes, incluindo lista e perfil do jogador.
- Player oficial incorporado em WebView no Android/iOS e iframe na web. Sem reprodução simulada, autoplay ou captura do vídeo. Ao sair da tela, o player é desmontado para interromper o áudio.
- “Abrir no YouTube” fica sempre disponível, inclusive se o canal, vídeo ou aparelho impedir a incorporação. A reprodução nativa precisa também ser conferida em aparelho físico; o Expo Go pode ter restrições de identificação do app.

## Referências oficiais

- [Uploads do canal pela Data API](https://developers.google.com/youtube/data/guides/implementation/videos)
- [Feed oficial por canal](https://developers.google.com/youtube/data/guides/push_notifications)
- [IFrame Player API](https://developers.google.com/youtube/iframe_api_reference)
- [Identificação do app e Referer em WebViews](https://developers.google.com/youtube/terms/required-minimum-functionality)
