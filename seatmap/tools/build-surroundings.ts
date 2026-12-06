/**
 * Vizinhança do estádio para a cena de compra: recorta o entorno do OpenStreetMap (gerado pela
 * ferramenta arquivada em seatmap/web/arquivo/entorno/, raio de 650 m) a um raio curto em volta do
 * estádio, e os picos com altitude para o relevo do horizonte. Só ambienta: a névoa de distância
 * junta a vizinhança, o relevo e o céu.
 *
 * Entrada: seatmap/web/arquivo/entorno/dados/surroundings-<estádio>.json
 * Saída:   assets/stadiums/<estádio>/seatmap/surroundings.json (vai para o app pelo `seat:build`)
 *
 * Uso: npx tsx seatmap/tools/build-surroundings.ts   (npm run seat:entorno)
 * Licença dos dados: ODbL, "© OpenStreetMap contributors" (a tela mostra a atribuição).
 */
import fs from 'node:fs';
import path from 'node:path';

import type { Surroundings } from '../../src/services/seatmap/types';

const ROOT = path.resolve(__dirname, '../..');
const STADIUMS = ['maracana'];
/** Raio do recorte (m): a vizinhança inteira que o OpenStreetMap trouxe; depois dela, relevo e névoa. */
const RADIUS = 650;

type P = [number, number];
const r2 = (n: number) => Math.round(n * 100) / 100;
const near = (pts: P[], r: number) => pts.some(([u, v]) => Math.hypot(u, v) < r);
const round = (pts: P[]) => pts.map(([u, v]) => [r2(u), r2(v)] as P);

/** Polilinha: só os trechos dentro do raio (com um ponto de sobra em cada ponta). */
function clipLine(pts: P[], r: number): P[][] {
  const out: P[][] = [];
  let cur: P[] = [];
  pts.forEach((p, i) => {
    const inside = Math.hypot(p[0], p[1]) < r;
    const nextIn = i + 1 < pts.length && Math.hypot(pts[i + 1]![0], pts[i + 1]![1]) < r;
    const prevIn = i > 0 && Math.hypot(pts[i - 1]![0], pts[i - 1]![1]) < r;
    if (inside || nextIn || prevIn) cur.push(p);
    else if (cur.length) {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  });
  if (cur.length > 1) out.push(cur);
  return out.map(round);
}

for (const id of STADIUMS) {
  const src = path.join(ROOT, 'seatmap/web/arquivo/entorno/dados', `surroundings-${id}.json`);
  const all = JSON.parse(fs.readFileSync(src, 'utf8'));
  const R = RADIUS;
  const data: Surroundings = {
    source: all.source,
    radius: R,
    roads: all.roads.flatMap((x: Surroundings['roads'][number]) => clipLine(x.pts, R).map((pts) => ({ ...x, pts }))),
    paths: all.paths.flatMap((x: Surroundings['paths'][number]) => clipLine(x.pts, R).map((pts) => ({ ...x, pts }))),
    rails: all.rails.flatMap((pts: P[]) => clipLine(pts, R)),
    // áreas e prédios inteiros (recortar polígono deformaria): entram os que tocam o raio
    areas: all.areas.filter((x: { pts: P[] }) => near(x.pts, R)).map((x: Surroundings['areas'][number]) => ({ ...x, pts: round(x.pts) })),
    buildings: all.buildings.filter((x: { pts: P[] }) => near(x.pts, R)).map((x: Surroundings['buildings'][number]) => ({ ...x, h: r2(x.h), pts: round(x.pts) })),
    trees: round(all.trees.filter(([u, v]: P) => Math.hypot(u, v) < R)),
    peaks: (all.peaks ?? []).map(([u, v, e]: [number, number, number]) => [Math.round(u), Math.round(v), Math.round(e)] as [number, number, number]),
  };
  const out = path.join(ROOT, 'assets/stadiums', id, 'seatmap/surroundings.json');
  fs.writeFileSync(out, JSON.stringify(data));
  const kb = (fs.statSync(out).size / 1024).toFixed(0);
  console.log(`ok ${path.relative(ROOT, out)} (${kb} KB: ${data.roads.length} ruas, ${data.areas.length} áreas, ${data.buildings.length} prédios, ${data.trees.length} árvores)`);
}
