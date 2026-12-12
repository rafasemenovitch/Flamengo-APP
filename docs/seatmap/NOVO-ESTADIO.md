# Como pôr outro estádio no mapa de compra

A compra usa o mapa do estádio (MapLibre, o mesmo do mapa de orientação) com as áreas de venda e as
cadeiras por cima, e a cena 3D (`seatmap/web/`) só para a vista do lugar. Nada disso conhece um
estádio pelo nome: tudo sai da **especificação** do estádio e dos dados do mapa dele.

## 0. Dados do mapa do estádio

O mapa da compra precisa dos mesmos dados do mapa de orientação: `assets/stadiums/<id>/venue.json`
(centro, rumo do campo), `stadium.geojson` (gramado, esplanada, fachada, rampas) e `gates.geojson`
(portões), gerados por `npm run map:data` (ver `docs/maracana/`). A partida acha os dados pelo id do
local (`services.venueMap.getStadiumData(match.venue.id)`). Para um estádio novo (Morumbis, por
exemplo), não se mexe no gerador; escrevem-se dados. A prova está em `assets/stadiums/_teste/`, um
estádio retangular inventado que sai do mesmo gerador (`screens/fase-8/01-estadio-de-teste.jpg`).

## 1. Especificação (`assets/stadiums/<id>/seatmap/stadium.spec.json`)

Formato e regras: `src/services/seatmap/schema.ts` (zod). O mais simples é copiar a do `_teste`.

- **Referencial:** metros, origem no centro do gramado, `bearing` (rumo do eixo maior do campo),
  `latitude`/`longitude`. **Os três têm de ser iguais ao `venue.json`** (centro e `pitchBearing`):
  é isso que põe cada bloco e cada cadeira no ponto exato do mapa (`seatmapGeo.test.ts` confere no
  Maracanã; acrescente o estádio novo ao teste).
- **`sides`:** os lados por ângulo (Norte, Leste...).
- **`pitch`, `bowl`, `tiers`:** gramado, contorno e anéis de arquibancada (fileiras, profundidade,
  altura, inclinação, corredores). Cada anel tem `source` e `confidence`.
- **`sectors`:** nome de venda (`ticketName`), nível, `seatingRule` (`assentoMarcado` ou
  `setorLivre`), `purchasable`, portões, rampas, `commerceSectorId` (liga ao preço) e extras.
- **`blocks`:** faixa angular, número de cadeiras (a contagem oficial manda: o gerador ajusta a
  geometria para dar exatamente esse número), numeração e cadeiras especiais.
- **`boxes`:** camarotes, se houver. **`visitorPresets`:** que setores são da visitante.
- **`pitch.tunnel`:** a boca do túnel dos jogadores, com fonte (aparece marcada na vista do lugar).
- Toda posição sem fonte fica `confidence: "estimado"`; divergências vão para o `SOURCES.md` do
  estádio. Nunca inventar contagem.

Se o estádio tem fontes que dão para calcular (como o manual do Maracanã), escreva um
`seatmap/tools/sources/<id>.ts` e um gerador no molde de `seatmap/tools/build-spec.ts`; senão, o
JSON pode ser escrito direto, validado pelo schema.

## 2. Vizinhança (opcional, mas é o que dá a imersão)

1. Baixar o entorno do OpenStreetMap (Overpass) com a ferramenta arquivada
   `seatmap/web/arquivo/entorno/build-surroundings.ts` (trocar o `ID` e usar `--fetch`): gera
   `dados/surroundings-<id>.json` (ruas, áreas, prédios, árvores, picos com altitude). Precisa do
   `assets/stadiums/<id>/venue.json` (centro e rumo, os mesmos do Modo Maracanã).
2. Pôr o id em `STADIUMS` de `seatmap/tools/build-surroundings.ts` e rodar `npm run seat:entorno`:
   recorta 650 m em volta e grava `assets/stadiums/<id>/seatmap/surroundings.json`.
3. Licença ODbL: a tela já mostra "© OpenStreetMap" quando há vizinhança.

Sem vizinhança, a cena usa um chão neutro até o horizonte, com o mesmo céu e a mesma névoa.

## 3. Registrar e gerar

- Pôr o id em `STADIUMS` de `seatmap/tools/build-webview.ts` e rodar `npm run seat:build`: gera
  `src/services/seatmap/generated/<id>.js`, `<id>-entorno.js` e o índice. O índice é por **id do
  local da partida** (`match.venue.id`): é assim que "Comprar ingresso" acha o mapa.
- Preços: uma linha por `commerceSectorId` em `src/data/demo/seatmapPrices.ts` (demonstração).
- Partida em estádio sem especificação: o app cai na compra antiga, sozinho.

## 4. Conferir

- `npm run check` (o `seatmapSpec.test.ts` valida o schema, a contagem por bloco e que o gerador
  não cita estádio nenhum).
- `npm run seat:dev` e abrir `seatmap/dev/index.html?stadium=<id>`; prints com
  `npm run seat:shots -- <fase>` (página de dev, com a placa de vídeo).
- Conferir no app (Expo Go): estádio em 3D com os setores à venda marcados e nomeados; setor de lugar
  marcado plano com blocos e cadeiras; pinça até a cadeira; card com a vista; compra pela lista;
  reserva e compra.
