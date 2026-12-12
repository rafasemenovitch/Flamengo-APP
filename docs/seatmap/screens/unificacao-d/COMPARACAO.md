# Unificação, fase D: compra pela lista

Um caminho completo sem o mapa (mapa que não abre, sem internet, leitor de tela): setor → bloco →
cadeira, com os mesmos dados, preços e regras. Os desenhos saem da mesma especificação do mapa.

| Print | O que mostra |
|---|---|
| 01 | Setores por lado (Oeste, Leste, Norte, Sul, Camarotes). Cada um com o estádio em miniatura e o setor aceso, regra, lugares livres e preço; visitante e esgotado apagados |
| 02 | Setor de lugar marcado: o desenho do setor visto da arquibancada, gramado em cima, blocos à venda em vermelho claro com contorno preto e número (vizinhos de outros setores em cinza); a lista de blocos embaixo |
| 03 | Bloco: cadeiras fileira a fileira, da A (perto do gramado) para o fundo, na ordem de quem está sentado; legenda e quantidade |
| 04 | Cadeira escolhida (o grupo da quantidade) e a barra com fila, cadeiras, preço e "Continuar" |
| 05 | "Continuar" leva ao card da cadeira, com a vista e o túnel |
| 06 | Setor de lugar livre: onde fica, preço, quantidade e "Continuar" (reserva) |
| 07 | Camarotes: número, lotação, nível, preço ou esgotado |
| 08–10 | Tema escuro |

## Identidade

Sem cards repetidos nem chips: linhas tipográficas, Anybody nos números (preço, bloco, camarote),
Schibsted no resto, separadores finos, vermelho só no que é seu (escolha, setor aceso). Os desenhos
usam as mesmas cores do mapa (`AREA_MAP`, `SEAT_MAP`) e as fontes do app.

## Consertos achados no caminho

- A cópia de "rede" da demonstração (JSON) transformava a ocupação de cada bloco num objeto sem
  tamanho: a contagem de livres dava zero. Agora sai como lista; teste novo.
- O lado de um setor sai do nome de venda (o Leste Inferior tem uma parte no canto Norte).
- O card da cadeira escolhida pela lista não fecha quando o mapa chega ao bloco dela.

## Acessibilidade

Cada cadeira, bloco e setor tem rótulo para leitor de tela ("Fila O, cadeira 7, livre"); com o
leitor de tela ligado a lista abre sozinha (fase 7).
