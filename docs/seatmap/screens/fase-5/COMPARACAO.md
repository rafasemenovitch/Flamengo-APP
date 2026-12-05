# Fase 5: o mapa dentro do app

Prints da versão web do app (exportada), 390 × 844. O mapa 3D só aparece com a chave ligada (painel de demonstração: toque longo no topo da Home → "Mapa de compra" → "Ligado"). Desligada, a compra antiga continua igual.

| Print | O que mostra |
|---|---|
| 01-estadio | Abertura à noite (jogo às 22h): cabeçalho com a partida, trilho de setores com o preço do plano, "Escolher pela lista" |
| 02-setor-marcado | Oeste Inferior: livres, portão, rampa, preço, quantidade e "Escolher para mim" |
| 03-card-do-lugar | Card do lugar (tema claro): vista do lugar, bloco, fila e cadeira em Anybody, preço do plano, código com "DEMONSTRATIVO", upgrade para Maracanã Mais |
| 04-reserva | Reserva de 10 minutos com cronômetro, Espaço Fla+, resumo e "Confirmar compra simulada" |
| 05-compra-concluida | Ingresso na carteira e oferta do cadastro do rosto |
| 06-carteira | O ingresso comprado na carteira que já existia |
| 07-lista-acessivel | O mesmo fluxo em lista (setor, bloco, fila, cadeira), para leitor de tela |
| 08-fora-de-casa | Jogo fora do Maracanã: volta para a compra antiga, sem erro |
| 09-claro-estadio, 10-claro-reserva | Tema claro |

## Corrigido nesta fase

- Breadcrumb cortava "Bloco 103" e encostava no selo DEMO: os itens anteriores encurtam, o último fica inteiro.
- Código do ingresso: o "DEMONSTRATIVO" inclinado em vermelho parecia quebrado. Agora são barras apagadas com a palavra embaixo.
- Botões da reserva não cabiam lado a lado: um embaixo do outro, largura cheia.
- O pop-up "Hoje tem Mengão" abria por cima da compra quando o app ia direto para ela. Agora só aparece com a Home na frente.
- O serviço citava o estádio pelo nome (proibido no código genérico): agora usa um índice de estádios gerado pelo `seat:build`.

## Modo Maracanã

Nenhum arquivo do Modo Maracanã mudou (`map/`, `src/features/maracana/`, `src/services/stadium/`, dados em `assets/stadiums/maracana/` fora de `seatmap/`), conferido pelo git.

## O que ainda parece genérico ou falta

- A lista acessível usa o `ListItem` padrão, com subtítulo em todo item. Funciona, mas é a parte mais "lista de app" da feature. Fica para a fase 7.
- No tema claro, a cena continua noturna (o jogo é à noite). Está certo pelo horário, mas o contraste com o fundo claro é forte.
- Ainda não testado no iPhone (Expo Go). Nos testes do computador, o 3D roda sem placa de vídeo e fica lento; no aparelho deve ser bem mais rápido, mas precisa ser confirmado.
