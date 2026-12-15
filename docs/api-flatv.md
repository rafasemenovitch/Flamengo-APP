# FlaTV: vídeos oficiais

Somente vídeos foram integrados. Notícias, Instagram e API de futebol mantêm as fontes e a estrutura existentes.

## Fluxo

YouTube oficial → `sync-flatv` (Cron de 15 minutos) → `flatv_videos` no Supabase → app.
O canal autorizado é `UCOa-WaNwQaoyFHLCDk7qKIw` (`@flamengo`, atualmente Flamengo TV).
O app não chama a API de metadados nem dispara sincronizações ao abrir telas. O player, os anúncios e a reprodução são do YouTube.

Sem `YOUTUBE_API_KEY`, a função lê o feed Atom oficial do canal: os 15 uploads mais recentes por consulta, acumulados no banco. Esse feed não permite buscar o arquivo antigo. A duração não vem nele e fica oculta. Para ativar a Data API v3, habilite **YouTube Data API v3** no Google Cloud, crie uma chave restrita a essa API e salve-a no segredo **YOUTUBE_API_KEY** da Edge Function. Nunca use `EXPO_PUBLIC_` para essa chave.

Com a chave configurada, a função percorre até 10 páginas da playlist oficial de uploads, 50 vídeos por página: até **500 uploads recentes e antigos**, sem duplicar os já presentes. Essa carga inicial é renovada a cada seis horas; entre as cargas, o Cron de 15 minutos busca a página mais recente. Não usa `search.list`. A data original de publicação é preservada. A validade de 30 dias considera a última atualização dos metadados, não a idade do vídeo: vídeos antigos continuam disponíveis enquanto forem atualizados.

Metadados sem atualização são removidos após 30 dias; RLS e cache local respeitam o mesmo prazo. Conteúdo indisponível não é substituído por demonstrações. Se a consulta falhar, o último catálogo real ainda válido pode aparecer offline.

## Instalação no projeto Supabase

Aplicar `202612120001_flatv.sql` e implantar `sync-flatv` com `--no-verify-jwt`. A função exige `x-sync-secret` e reutiliza `SYNC_SECRET` existente. O Cron reutiliza os segredos `project_url` e `sync_secret` do Vault, sem mudar os jobs de futebol. Invocar `public.call_sync_flatv()` uma vez para carregar o catálogo inicial. A função bloqueia execuções concorrentes e respeita cache de 14 minutos. Registro em `sync_log` com endpoint `youtube/flatv`, sem chaves nem URLs privadas.

Anon e usuários autenticados só podem ler vídeos disponíveis. Escritas e controle da sincronização são exclusivos do servidor. O catálogo não armazena favoritos ou dados de perfis.

## App

- Home: “FlaTV” contém “Novidades rápidas”, com até seis Shorts em miniaturas 9:16 e rolagem lateral, terminando em “Ver mais”. “Novos vídeos” mostra somente vídeos normais, com miniaturas 16:9 empilhadas e “Ver mais” no fim.
- A personalização “Para você” fica nos vídeos longos: prioridade para menções a favoritos no título, depois descrição, interesses e data. Nomes vêm do elenco já carregado pelo app. Sem correspondência, mostra recentes sem alegar personalização inexistente.
- Miniaturas e títulos originais nos componentes existentes, incluindo lista e perfil do jogador.
- Player oficial incorporado em WebView no Android/iOS e iframe na web. Sem reprodução simulada, autoplay ou captura do vídeo. Ao sair da tela, o player é desmontado para interromper o áudio.
- “Abrir no YouTube” fica sempre disponível, inclusive se o canal, vídeo ou aparelho impedir a incorporação. A reprodução nativa precisa também ser conferida em aparelho físico; o Expo Go pode ter restrições de identificação do app.
- Shorts abrem numa tela própria, sem abas, com título na área inferior e navegação lateral (esquerda: próximo; direita: anterior). Botões equivalentes atendem leitores de tela e quem prefere tocar. Só o player da página ativa fica montado; sair da tela ou trocar de vídeo interrompe o anterior. Título e controles do app ficam fora da área do player oficial.
- O “A seguir” de um vídeo normal contém apenas outros vídeos normais, com miniaturas horizontais.

## Separação dos formatos

Aplicar também `202612120002_flatv_formats.sql` e atualizar `sync-flatv`. O campo `video_format` é `short`, `long` ou `unknown`. A função lê o link alternativo do feed oficial: `/shorts/ID` identifica Short e `/watch?v=ID` identifica vídeo normal. Não infere pelo título, hashtag ou proporção da miniatura (as miniaturas de Shorts podem ser horizontais com barras).

Com a Data API habilitada, o feed também identifica os formatos mais recentes. Para vídeos antigos, `videos.list` solicita `player` com `maxWidth` e `maxHeight`: quando o YouTube conhece a proporção original, retorna `embedWidth`/`embedHeight`. Vídeos horizontais são normais; verticais/quadrados obedecem ao limite de Shorts aplicável à data de publicação (60 segundos antes de 15/10/2024, 180 segundos depois). Duração menor sozinha não prova que seja Short. Na ausência desses metadados, preserva o formato conhecido; acima de três minutos é vídeo normal, e o restante fica `unknown` até a fonte confirmar.

Aplicar `202612120003_flatv_archive.sql` para registrar `archive_synced_at`. O servidor só marca a carga do arquivo como concluída depois de salvar o catálogo inteiro consultado. Falhas preservam o catálogo anterior. O app lê até 500 registros do Supabase e mostra 12 itens por vez no “Ver mais”, com “Carregar mais vídeos” para continuar sem montar centenas de miniaturas de uma vez. Mudar o formato ou os filtros volta à primeira página.

## Referências oficiais

- [Uploads do canal pela Data API](https://developers.google.com/youtube/data/guides/implementation/videos)
- [Feed oficial por canal](https://developers.google.com/youtube/data/guides/push_notifications)
- [IFrame Player API](https://developers.google.com/youtube/iframe_api_reference)
- [Identificação do app e Referer em WebViews](https://developers.google.com/youtube/terms/required-minimum-functionality)
- [Regras de duração e proporção dos Shorts](https://support.google.com/youtube/answer/15424877?hl=en)
- [Paginação da playlist oficial](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list)
- [Proporção informada em `videos.player`](https://developers.google.com/youtube/data/reference/rest/v3/videos#player)
