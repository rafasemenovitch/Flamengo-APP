# Ajustes pedidos depois da fase 5 (05/12/2026)

Pedidos do Rafael depois de ver a fase 5. Entram antes da troca do fluxo (fase 6).

**Estado (05/12/2026):** os cinco feitos; prints e comparação em `screens/fase-ajustes/`. Falta a aprovação.

## 1. Zoom até a cadeira

Hoje o zoom para longe demais das cadeiras: com o dedo, não dá para escolher com calma.

- No nível bloco, a pinça deve chegar bem perto, a ponto de cada cadeira ficar grande o bastante para o dedo (≥ 44 pt).
- Limites de distância por nível revistos (`seatmap/web/controller.ts`, `minDistance`), com colisão para a câmera não atravessar degraus.

## 2. Luz natural, sem brilho estourado

A luz da fase 2 está clara demais em partes: reluz, fica artificial.

- Rever exposição, tone mapping, intensidade do sol e do céu, bloom e o brilho dos materiais (cadeiras e concreto menos lustrosos).
- Meta: luz de dia nublado-claro ou fim de tarde, como nas referências, sem áreas estouradas.

## 3. Sem modo noturno

Noite com refletores acesos atrapalha quem quer escolher lugar. Sai a luz de noite; a cena é sempre de dia,
qualquer que seja o horário do jogo. Os refletores ficam como peças apagadas no anel. O controle de luz do painel de demonstração sai.

## 4. Um pouco do entorno real

O fundo preto em volta deixa a cena pouco imersiva. Não é um mapa da cidade: só a vizinhança imediata, como na referência.

- Raio curto em volta do estádio (esplanada, praças, árvores, ruas e prédios mais próximos), que se dissolve no fundo.
- Igual à vida real: dados do OpenStreetMap que já estão em `seatmap/web/arquivo/entorno/dados/` (licença ODbL, atribuição na tela).
- Leve: árvores instanciadas e volumes simples, sem entrar na conta de quadros da compra.

## 5. Navegação fluida, por toque ou por pinça (mecânica do vídeo de referência)

Toque: setor (Oeste Inferior) → a câmera voa até o setor; bloco (104) → aproxima mais, com as cadeiras perto; cadeira → escolhe.
Isso já existe, mas a etapa do bloco fica longe demais (item 1).

Falta a pinça andar entre as etapas, como no vídeo:

- aproximar no estádio além do limite entra no setor que está no centro da tela; no setor, entra no bloco do centro;
- afastar além do limite volta uma etapa (bloco → setor → estádio), com o breadcrumb e a folha acompanhando;
- cadeira só é tocável na etapa final (bloco). Antes disso, tocar perto de cadeiras aproxima até aquela região, nunca escolhe lugar;
- a passagem de uma etapa para outra é contínua (sem salto de câmera), nos dois sentidos.

# Segunda rodada (06/12/2026, depois de ver no celular)

1. **Sair só pela seta.** Arrastar da esquerda para a direita não pode fechar a compra; só a seta do topo sai.
2. **Zoom contínuo.** Além de ir tocando (setor → bloco → cadeira), a pinça leva do estádio até a cadeira num gesto só, sem saltos.
3. **Folhas menores.** A folha do setor (nome, preço, foto da vista) ocupa espaço demais: a cena quase não aparece.
4. **Arrastar a folha para baixo fecha** (e volta um nível).
5. **Volta ao estádio sempre igual:** visto de cima, centralizado, mesmo zoom.
6. **Áreas marcadas:** setores (e, dentro do setor, blocos como 104, 105) com preenchimento vermelho claro, contorno preto e nome. Do alto tem que dar para saber onde é Norte, Sul, Leste, Oeste e visitante.
7. **Gestos:** um dedo move a vista (arrasta o mapa); dois dedos mudam a inclinação (de cima para perspectiva) e aproximam. Hoje um dedo gira a câmera.
