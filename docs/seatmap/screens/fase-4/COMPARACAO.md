# Fase 4: cadeiras, vista do lugar e camarotes, comparação com as referências

Prints e vídeos da página `seatmap/dev/` (celular 390 × 844), gerados por `npx tsx seatmap/tools/shots.ts 4`
com toques de verdade. A interface (folha, card, botões) é uma prévia em HTML, com os tokens e as fontes do
app, do que vira React Native na fase 5.

## O que foi feito

- **Cadeiras individuais só no nível bloco:** o bloco escolhido e os vizinhos visíveis (2.655 no bloco 102),
  uma instância por cadeira (assento, encosto e suporte, plástico com leve brilho). O degrau desses blocos
  fica sem as cadeiras pintadas. Entram fileira a fileira (sem animação com "reduzir movimento").
- **Estados:** livre na cor real da cadeira; ocupada com a cor real apagada; reservada em cinza claro;
  escolhida na cor de seleção do app; vaga de cadeirante como plataforma branca.
- **Ocupação demonstrativa determinística por partida** (`src/services/seatmap/occupancy.ts`): meio do setor
  mais cheio, fileiras do meio mais cheias, grupos juntos; cenários lotado, normal, metade e vazio; setor esgotado.
- **Toque com o dedo:** área de 44 pt; escolhe a cadeira livre mais perto. Só aparece "Ocupada" quando o dedo
  cai em cima de uma ocupada sem livre por perto (`04`, setor esgotado).
- **Quantidade de 1 a 4:** o grupo junto que contém a cadeira tocada; se não cabe, o grupo livre mais perto
  no bloco (`03`: cadeiras 9–12, R$ 280).
- **"Escolher para mim":** os melhores lugares juntos do setor (centrais, fileira perto do meio) e voo até
  eles (`05`).
- **Card estilo ingresso:** "Sua vista" (foto tirada pela cena do olho do torcedor, 1,15 m acima do piso),
  setor e nível, bloco, fila, cadeira, portão e rampa, preço do plano (Nação Maraca 2), código decorativo com
  marca d'água DEMONSTRATIVO, "Ficar com este lugar" e "Ver outro lugar". A cena desloca a vista para as
  cadeiras escolhidas ficarem acima do card.
- **Vista do lugar em tela cheia, em 3D ao vivo:** voo até o olho do torcedor, lente abrindo de 34° para 62°,
  arrastar para olhar em volta, céu só nessa vista (`06`).
- **Upgrade:** do Oeste Inferior para o Maracanã Mais, com a diferença de preço, voando até os melhores
  lugares de lá (`07`).
- **Camarotes:** vidro claro, interior aceso, poltronas em duas fileiras; câmera de frente para o vidro;
  card com nome, nível, lugares, preço demonstrativo, "Esgotado", "Ver a vista" e "Escolher camarote"
  (`08`, `09`). A parede do fundo do anel inferior não passa mais do piso dos camarotes.
- **Setor livre:** folha com "Lugar livre no setor", a vista do setor (foto de um lugar central), portões e
  rampas e o Espaço Fla+ (`10`).

## Comparação com as referências

| Referência | Aqui | Situação |
|---|---|---|
| 05: cadeiras com estado, "Taken" | `01`, `04` | No nível na leitura; as cores seguem o app (escolhida em vermelho) e as reais do estádio, não azul/vermelho |
| 06: card do bloco | `02`, `03` | Card mais completo (vista, fila, cadeira, portão, rampa, plano) |
| 07/08: camarote, "Sold out" | `08`, `09` | Interior mais simples (poltronas em blocos); vista do camarote no nível |
| 09: vista do lugar em tela cheia | `06` | No nível, com olhar em volta ao vivo |

## O que ainda está abaixo

| Ponto | O que vou fazer |
|---|---|
| Interior dos camarotes simples (paredes lisas, poltronas em blocos) | Fase 7: mobiliário e acabamento |
| De perto, as cadeiras pintadas dos blocos não vizinhos destoam das de verdade | Fase 7: mais vizinhos no perfil alto |
| Prévia da interface em HTML | Fase 5: React Native com os componentes do design system |
| Preço de camarote sem fonte pública | Marcado como demonstrativo |

## Desempenho no nível bloco (Chrome no Mac, escala 3)

| Perfil | Em movimento | Draw calls | Triângulos | Cadeiras |
|---|---|---|---|---|
| Alto | 53 fps | 34 | 339 mil | 2.655 |
| Baixo | 61 fps | 20 | 283 mil | 2.655 |
