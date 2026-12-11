# Unificação, fase A: o mapa do Modo Maracanã na compra

A compra passa a usar o mesmo mapa do Modo Maracanã (MapLibre): mesmo terreno, mesma cidade, mesmo
estádio, mesmo HTML no app. O código da compra fica em `map/web/compra/`, com estilo próprio
(`map/styles/compra-*.json`, gerado por `npm run map:styles`).

| Print | O que mostra |
|---|---|
| 01, 02 | Estádio de cima, centralizado, eixo do campo na vertical; áreas à venda em vermelho claro com contorno preto e nome (Norte, Sul, Leste, Oeste, Maracanã Mais, Visitante); portões. Temas claro e escuro |
| 03 | Toque no Oeste Inferior: a câmera voa até o setor, de frente para o campo; números dos blocos |
| 04 | Toque no bloco 103: o bloco escolhido em vermelho |
| 05 | Seta duas vezes: volta ao estádio no mesmo enquadramento do início |
| 06 | Só pinça, do estádio até "Maracanã Mais › Bloco 104" (o nível acompanha a câmera) |
| 07 | Dois dedos para cima: perspectiva |
| 08 | Setor escolhido pelo trilho de setores |

## Como ficou a correspondência

O Modo Maracanã desenha o Maracanã Mais e o Leste Mais dentro do Oeste e do Leste Inferior; a venda
separa esses setores (o bloco 103 tem uma parte em cada). Por isso as áreas de venda saem da
especificação do mapa de compra (`src/services/seatmap/geo.ts`), no mesmo referencial do estádio
(mesmo centro e rumo): cada bloco e, na fase B, cada cadeira, ficam no ponto exato. O teste
`seatmapGeo.test.ts` confere o referencial, a ida e volta (< 1 cm) e uma área por bloco.

## Modo Maracanã sem mudança

Prints da fase 3 do Modo Maracanã (17 telas: estádio, níveis, "onde você está", filtros, seleção,
rótulos, painel) gerados com o código de antes e com o de agora: **0 pixel de diferença** em todas.
Os estilos `maracana-*.json` saem idênticos do gerador.

## Ainda não (próximas fases)

- Cadeiras no mapa (fase B): no bloco, hoje o bloco inteiro fica vermelho; "Escolher para mim" já leva ao bloco certo.
- Vista do lugar (fase C): o card da cadeira está sem a foto da vista.
- Camarotes: o toque no camarote ainda não abre o card (fase B).
