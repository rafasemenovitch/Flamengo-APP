# Unificação, fase C: a vista do lugar no 3D

O 3D (Three.js) saiu da navegação e ficou só para a vista. Ele monta escondido na primeira vista
pedida (uma cadeira, um camarote ou um setor de lugar livre) e fica pronto para as próximas. A
navegação continua no mapa do estádio, leve.

| Print | O que mostra |
|---|---|
| 01 | Card da cadeira (Oeste Inferior, bloco 103) com a foto "Sua vista" e o túnel dos jogadores marcado |
| 02 | "Ver a vista": tela cheia, dá para olhar em volta; a marca acompanha |
| 03 | Leste Inferior (lugar livre): miniatura da vista do meio do setor; sem números de bloco |
| 04 | Do Leste, olhando em volta: o túnel do outro lado do campo, entre os bancos |
| 05 | Norte · nível 1: vista do meio do setor |
| fonte | Manual da Instalação (2019), p. 26: Fig. 14 (área de competição, lado da Tribuna de Honra) e Fig. 15 (túnel no meio-campo, entre os bancos) |

## Correspondência

A cadeira tocada no mapa e a da vista são a mesma: as duas saem do mesmo `StadiumLayout` e do mesmo
referencial (fase B). A vista é tirada do olho de quem está sentado (1,15 m acima do degrau), olhando
o centro do campo.

## Vistas representativas

Setores de lugar livre (Norte, Sul, Leste, inferior e superior): uma cadeira no meio do setor (bloco
do meio da faixa, fileira do meio, cadeira do meio). Miniatura ao lado do nome; tocar abre a vista
para olhar em volta.

## Túnel dos jogadores

- Posição: meio-campo, lado Oeste, entre os bancos (`fonte_unica`, Manual 2019, Fig. 14 e 15),
  registrada na especificação (`pitch.tunnel`) e no `SOURCES.md`. Teste confere fonte e posição.
- No 3D: cobertura de saída clara, boca escura virada para o gramado, contorno escuro.
- No app: "Túnel dos jogadores" sobre a foto e sobre a vista aberta, com a fonte do app; some se o
  túnel estiver fora do quadro ou atrás da arquibancada.

## Outros

- Os botões da vista em tela cheia ganharam fundo escuro translúcido (liam mal sobre o piso claro).
- Se o 3D não abrir, a compra continua: o card fica sem foto e sem "Ver a vista".
