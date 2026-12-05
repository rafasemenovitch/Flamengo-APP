# Ajustes depois da fase 5

Pedidos em `docs/seatmap/AJUSTES.md`. Prints da página de dev (390 × 844) e um do app.

| Print | O que mostra |
|---|---|
| 01-estadio | Abertura com a vizinhança real (OpenStreetMap) se dissolvendo no fundo, luz de dia natural |
| 02-bloco-chegada | Chegada ao bloco: agora a ~35 m (antes, até 110 m). As cadeiras já aparecem uma a uma |
| 03-bloco-pinca-perto | Pinça no bloco: chega até ~3 m da cadeira |
| 04-pinca-estadio-setor | Pinça no estádio entra no setor entre os dedos (Oeste Inferior) |
| 05-pinca-setor-bloco | Pinça no setor entra no bloco entre os dedos (102) |
| 06-pinca-volta | Afastar no setor volta ao estádio |
| 07-tema-claro | A vizinhança some no fundo claro do tema |
| 08-vista-do-lugar | Vista da cadeira com a luz nova (refletores apagados) |
| 09-sem-entorno-antes | Como era: só a esplanada no fundo preto |
| 10-no-app | No app: jogo às 23h30 e a cena continua de dia; atribuição do OpenStreetMap |
| video-pinca | Estádio → setor → bloco → cadeira só com a pinça, e a volta |

## O que mudou

1. **Zoom até a cadeira.** O bloco abre perto e a pinça vai até a cadeira; a área de toque cresce com a cadeira na tela.
2. **Pinça entre níveis.** Aproximar além do limite entra no setor ou bloco entre os dedos; afastar volta um nível. A troca é um voo curto que continua o gesto. Um gesto troca no máximo um nível.
3. **Luz natural.** Sol mais contido, sombra que escurece sem apagar, mapeamento de tons neutro (sem estourar o branco), cadeiras e concreto foscos, branco da fachada como concreto pintado, sem brilho (bloom).
4. **Sem noite.** Saiu o modo noturno, os refletores acesos, o controle de luz do painel e a mensagem `setLighting`. O horário do jogo só decide de onde vem o sol.
5. **Vizinhança.** Ruas, calçadas, praças, prédios e árvores reais num raio de ~330 m (`npm run seat:entorno`), sumindo a partir de ~50 m da fachada. Vai para a cena pelo `init`, nunca dentro do HTML.

## O que ainda acho fraco

- As árvores são esferas simples; de cima funcionam, de perto parecem maquete.
- No bloco, com ocupação alta, a cadeira ocupada (cinza azulado) e a livre (azul) ainda se parecem demais. Vale reforçar o contraste.
- A luz está mais natural, mas ainda não tem a riqueza das referências (céu com nuvens, oclusão mais forte entre fileiras). Fica para a fase 7.
