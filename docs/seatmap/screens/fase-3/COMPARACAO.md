# Fase 3: navegação, comparação com as referências

Prints e vídeos da página `seatmap/dev/` (celular 390 × 844), gerados por `npx tsx seatmap/tools/shots.ts 3`.
Os toques são simulados como dedo de verdade (eventos de toque do Chrome), não por chamada direta: o
caminho testado é o mesmo do celular.

## O que foi feito

- **Três níveis:** estádio (vista aérea, 62°), setor (câmera perto e alta, de frente para o setor) e
  bloco (de frente para o bloco, na altura da arquibancada). Ao entrar num setor, os outros recuam
  (escurecem e perdem cor); no bloco, ele acende na cor de seleção do app.
- **Voo da câmera:** de 1,0 a 1,6 s pela distância, curva de Bézier com o ponto de controle acima do
  caminho (arco de drone) e easeInOutCubic. Medido num voo estádio → setor: 120 quadros em 2 s, velocidade
  em sino (acelera, pico no meio, freia suave), maior intervalo entre quadros de 35 ms.
- **Reduzir movimento:** troca por esmaecimento curto (`video-reduzir-movimento.webm`).
- **Gestos (camera-controls):** um dedo gira, pinça aproxima, dois dedos arrastam. Limites por nível:
  inclinação (nunca por baixo do gramado), distância, giro (no setor e no bloco, até ~55° para cada lado)
  e área do alvo (não sai do estádio).
- **Toque × arraste:** só é toque com menos de 8 px e 300 ms; um giro nunca seleciona nada (`08`).
- **Toque longo (450 ms):** etiqueta sem navegar, com destaque: setor no estádio (`05`), bloco no setor
  (`06`), setor esgotado (`10`). Toque duplo fora de alvo aproxima um passo.
- **O que é tocável em cada nível:** no estádio, setores à venda (fora da venda e esgotado só mostram a
  etiqueta); no setor com lugar marcado, os blocos; no setor livre (Norte, Sul, Leste), não há nível de
  bloco (`04`); camarotes levam ao trecho dos camarotes (`07`).
- **Breadcrumb e voltar** sobem um nível por vez, com voo; o voltar do sistema (Esc na página de dev) também.
- **Âncora sempre dentro do setor:** o Oeste Inferior envolve o Maracanã Mais (e o Leste Inferior, o Leste
  Mais); a câmera e a etiqueta usam o bloco do setor mais perto do meio dele.
- **Cantos entre anéis superiores:** rampa contínua na cor do anel branco no lugar das cunhas cinza.
- **Protocolo tipado** app ↔ cena (`seatmap/web/protocol.ts`), pronto para a WebView da fase 5.

## Comparação com as referências

| Referência | Aqui | Situação |
|---|---|---|
| 01/02: aérea, setor laranja com a etiqueta | `05`: toque longo acende o setor em vermelho com nome, regra e preço | No nível |
| 03/04: câmera aproxima e mostra os blocos | `02`: voo até o setor, blocos e escadas legíveis, vizinhos recuam | No nível na leitura; a referência é paisagem e mostra o setor inteiro. Na tela em pé o setor passa das laterais e o giro mostra as pontas (escolha para os blocos ficarem grandes para o dedo) |
| 05: bloco com as cadeiras | `03`: voo até o bloco, bloco em destaque | Cadeiras individuais e estados entram na fase 4 |
| 07/08: camarotes | `07`: nível dos camarotes | Interior com vidro e poltronas na fase 4 |

## O que ainda está abaixo

| Ponto | O que vou fazer |
|---|---|
| Cadeiras ainda pintadas nos degraus no nível bloco | Fase 4 (cadeiras instanciadas e estados) |
| À noite, no nível setor, os refletores perto iluminam a arquibancada quase como de dia (`09`) | Fase 7: intensidade por distância e exposição da noite |
| Sensação real dos gestos no dedo | Só se confirma no celular, na fase 5 |
| A interface desta página (breadcrumb, etiqueta) é provisória | Na fase 5 vira React Native com os componentes do design system |
