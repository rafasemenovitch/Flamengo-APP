# Fase 8: outro estádio, guia e regras, mais o passe de realismo

## Outro estádio pelo mesmo gerador

`01-estadio-de-teste`: a Arena de Teste (`assets/stadiums/_teste/`, retangular, setores e blocos
diferentes) sai do mesmo gerador, sem nenhuma linha de código nova: arquibancadas, áreas marcadas,
céu e chão até o horizonte. Guia para um estádio de verdade: `docs/seatmap/NOVO-ESTADIO.md`.
Regras dos dois mapas no `CLAUDE.md` (Modo Maracanã e mapa de compra).

## Realismo (pedido junto com esta fase)

| Antes | Agora |
|---|---|
| Vizinhança de ~330 m sumindo num fundo da cor do tema (preto no escuro) | Vizinhança real de 650 m (OpenStreetMap), depois a cidade baixa da Zona Norte até ~2,6 km e o relevo real (picos com altitude) até 7 km |
| Sem céu (só iluminava) | Céu físico visível, com nuvens altas procedurais, e névoa de distância que junta cidade, relevo e horizonte |
| Prédios lisos, todos do mesmo cinza | Janelas de dia nas paredes (vidro escuro, um pouco de reflexo), tons variados |
| Estádio sem vizinhança: fundo vazio | Chão neutro até o horizonte, mesmo céu e névoa |

Prints: `02-app-estadio` (de cima, a cidade cobre a tela) e `03-app-perspectiva` (dois dedos para
cima: céu, horizonte e cidade). Mais vistas inclinadas: `screens/fase-ajustes2/08..10-perspectiva*`.

## O que ainda acho fraco

- A cidade depois de 650 m é procedural (caixas com janelas): de longe convence, de perto é maquete.
- As árvores ainda são esferas simples; a grama do gramado e o concreto não têm textura fina.
- Na perspectiva, um nome de área do lado de lá do estádio pode aparecer em cima da fachada (o nome não sabe que está escondido).
- Céu e névoa ainda não têm a riqueza de um HDR real; seguem sem nenhum arquivo baixado.
