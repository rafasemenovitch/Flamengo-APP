# Entorno do estádio (arquivado)

Material para uma **futura melhoria do Modo Maracanã** (o mapa de orientação, MapLibre). Não é
carregado em lugar nenhum: a cena de compra (seatmap) mostra só o estádio, sem cidade em volta.

O que tem aqui:

- `surroundings.ts`: gera ruas com faixa central, caminhos, trilhos, áreas (grama, parque, mata, água,
  estacionamento, calçada), prédios em volume com janelas acesas à noite, árvores instanciadas, postes e o
  relevo distante a partir de picos reais.
- `materials.ts`: materiais do chão e dos prédios.
- `build-surroundings.ts`: baixa o entorno do OpenStreetMap (Overpass) e gera `dados/surroundings-<estádio>.json`.
  Uso: `npx tsx seatmap/web/arquivo/entorno/build-surroundings.ts [--fetch]`.
- `dados/`: consultas brutas do OSM (05/12/2026; entorno num raio de 650 m e 249 picos com altitude, como o
  Pico da Tijuca e o Sumaré) e o JSON gerado.

Licença dos dados: ODbL, "© OpenStreetMap contributors" (atribuição obrigatória onde for exibido).

Para reaproveitar no Modo Maracanã, o caminho natural é transformar `dados/surroundings-maracana.json` em
camadas do estilo do mapa, sem mexer nesta pasta enquanto o Modo Maracanã não for retomado.
