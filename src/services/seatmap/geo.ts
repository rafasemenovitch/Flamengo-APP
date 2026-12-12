/**
 * Ponte entre a especificação do mapa de compra (metros no referencial do gramado) e o mapa do
 * estádio (longitude e latitude). A especificação foi montada a partir do mesmo centro e do mesmo
 * rumo do mapa de orientação, então a conversão é exata nos dois sentidos: a cadeira "104:K:12"
 * cai no mesmo ponto no mapa e na cena 3D da vista do lugar.
 *
 * Também gera as áreas de venda (blocos, setores, camarotes e os pontos dos números) que o mapa
 * de compra desenha. Genérico: nada aqui conhece um estádio específico.
 */
import { StadiumLayout, polar, spanAt, spanLength } from './layout';
import type { StadiumSpec } from './types';

type LngLat = [number, number];
type Feature = {
  type: 'Feature';
  properties: Record<string, string | number>;
  geometry: { type: 'Polygon'; coordinates: LngLat[][] } | { type: 'Point'; coordinates: LngLat };
};

/** Metros por grau de latitude usados na especificação (os mesmos do gerador dela). */
const KY = 110540;

/** Conversões do referencial da especificação para longitude/latitude e de volta. */
export function geoFrame(spec: Pick<StadiumSpec, 'latitude' | 'longitude' | 'bearing'>) {
  const KX = 111320 * Math.cos((spec.latitude * Math.PI) / 180);
  const b = (spec.bearing * Math.PI) / 180;
  const s = Math.sin(b),
    c = Math.cos(b);
  return {
    /** (u, v) em metros → [longitude, latitude]. A rotação é a sua própria inversa. */
    toLngLat(u: number, v: number): LngLat {
      const x = u * s + v * c,
        y = u * c - v * s;
      return [spec.longitude + x / KX, spec.latitude + y / KY];
    },
    toUV([lng, lat]: LngLat): [number, number] {
      const x = (lng - spec.longitude) * KX,
        y = (lat - spec.latitude) * KY;
      return [x * s + y * c, x * c - y * s];
    },
  };
}

/** Faixa angular amostrada a cada ~1° (no sentido da faixa), com as duas pontas. */
function sampleSpan(span: { from: number; to: number; dir: 'cw' | 'ccw' }) {
  const n = Math.max(2, Math.ceil(spanLength(span)));
  return Array.from({ length: n + 1 }, (_, i) => spanAt(span, i / n));
}

/**
 * Áreas de venda para o mapa: um polígono por bloco (da primeira à última fileira), um por
 * camarote, o contorno de cada setor em cada anel (blocos vizinhos juntos) e o ponto do número
 * de cada bloco. `sector` e `ref` (número do bloco) vão nas propriedades; `block` é o id do bloco
 * na especificação.
 */
export function saleAreas(spec: StadiumSpec, layout = new StadiumLayout(spec)) {
  const geo = geoFrame(spec);
  const features: Feature[] = [];
  const ring = (tierId: string, phis: number[], r0: (phi: number) => number, r1: (phi: number) => number): LngLat[] => {
    const front = phis.map((p) => polar(p, r0(p)));
    const back = phis.map((p) => polar(p, r1(p))).reverse();
    const pts = [...front, ...back].map((q) => geo.toLngLat(q.u, q.v));
    void tierId;
    return [...pts, pts[0]!];
  };
  const levelOf = (sectorId: string) => spec.sectors.find((s) => s.id === sectorId)?.level ?? '1';

  for (const b of spec.blocks) {
    const t = layout.tier(b.tierId);
    const phis = sampleSpan(b.span);
    const front = (p: number) => layout.front(t.id, p);
    const back = (p: number) => layout.front(t.id, p) + layout.depth(t);
    // degraus para o mapa em 3D: o bloco em faixas da frente para o fundo, cada uma na altura
    // real da sua última fileira (como a arquibancada em degraus do mapa do estádio)
    const STEPS = 6;
    for (let k = 0; k < STEPS; k++) {
      const f0 = k / STEPS,
        f1 = (k + 1) / STEPS;
      const top = layout.rowHeight(t, Math.max(0, Math.round(t.rows * f1) - 1)) + 0.5;
      features.push({
        type: 'Feature',
        properties: { kind: 'step', sector: b.sectorId, block: b.id, ref: b.label, level: levelOf(b.sectorId), base: 0, top: Math.round(top * 10) / 10 },
        geometry: {
          type: 'Polygon',
          coordinates: [ring(t.id, phis, (p) => front(p) + layout.depth(t) * f0, (p) => front(p) + layout.depth(t) * f1)],
        },
      });
    }
    features.push({
      type: 'Feature',
      properties: { kind: 'block', sector: b.sectorId, ref: b.label, block: b.id, tier: t.id, level: levelOf(b.sectorId) },
      geometry: { type: 'Polygon', coordinates: [ring(t.id, phis, front, back)] },
    });
    const mid = spanAt(b.span, 0.5);
    const at = polar(mid, layout.front(t.id, mid) + layout.depth(t) * 0.5);
    features.push({
      type: 'Feature',
      properties: { kind: 'label', sector: b.sectorId, ref: b.label, block: b.id, level: levelOf(b.sectorId) },
      geometry: { type: 'Point', coordinates: geo.toLngLat(at.u, at.v) },
    });
  }

  for (const bx of spec.boxes) {
    const t = layout.tier(bx.ring.tierId);
    const phis = sampleSpan(bx.span);
    const front = (p: number) => layout.front(t.id, p) + bx.ring.offset;
    features.push({
      type: 'Feature',
      properties: { kind: 'box', sector: bx.sectorId, ref: bx.label, box: bx.id, level: levelOf(bx.sectorId), base: bx.floor, top: bx.floor + bx.height },
      geometry: { type: 'Polygon', coordinates: [ring(t.id, phis, front, (p) => front(p) + bx.ring.depth)] },
    });
    // número do camarote ("201"), no meio dele
    const mid = spanAt(bx.span, 0.5);
    const at = polar(mid, front(mid) + bx.ring.depth / 2);
    features.push({
      type: 'Feature',
      properties: { kind: 'label', sector: bx.sectorId, ref: bx.label.replace(/\D+/g, '') || bx.label, box: bx.id, level: levelOf(bx.sectorId) },
      geometry: { type: 'Point', coordinates: geo.toLngLat(at.u, at.v) },
    });
  }

  // contorno de setor: por anel, os blocos vizinhos (vão < 2,5°) viram uma faixa só
  const groups = new Map<string, typeof spec.blocks>();
  for (const b of spec.blocks) {
    const k = `${b.sectorId}|${b.tierId}`;
    groups.set(k, [...(groups.get(k) ?? []), b]);
  }
  for (const [k, blocks] of groups) {
    const [sectorId, tierId] = k.split('|') as [string, string];
    const t = layout.tier(tierId);
    // ordena pelo começo da faixa, no sentido em que as faixas andam
    const sorted = [...blocks].sort((a, b) => a.span.from - b.span.from);
    const runs: { from: number; to: number; dir: 'cw' | 'ccw' }[][] = [];
    for (const b of sorted) {
      const last = runs[runs.length - 1];
      const touches = last?.some((s) => Math.min(...[s.from, s.to].flatMap((x) => [b.span.from, b.span.to].map((y) => Math.abs(((x - y + 540) % 360) - 180)))) < 2.5);
      if (last && touches) last.push(b.span);
      else runs.push([b.span]);
    }
    for (const run of runs) {
      const phis = run.flatMap(sampleSpan);
      // ordem angular contínua para o contorno
      const ref = phis[0]!;
      phis.sort((a, b) => ((a - ref + 540) % 360) - ((b - ref + 540) % 360));
      features.push({
        type: 'Feature',
        properties: { kind: 'sector', sector: sectorId, tier: tierId, level: levelOf(sectorId) },
        geometry: {
          type: 'Polygon',
          coordinates: [ring(tierId, phis, (p) => layout.front(t.id, p), (p) => layout.front(t.id, p) + layout.depth(t))],
        },
      });
    }
  }
  return { type: 'FeatureCollection' as const, features };
}

/** Centro (longitude, latitude) de um conjunto de polígonos: para mirar a câmera e pôr nomes. */
export function centerOf(features: { geometry: { type: string; coordinates: unknown } }[]): LngLat {
  let x = 0,
    y = 0,
    n = 0;
  for (const f of features)
    if (f.geometry.type === 'Polygon')
      for (const [lng, lat] of (f.geometry.coordinates as LngLat[][])[0]!) {
        x += lng;
        y += lat;
        n++;
      }
  return [x / Math.max(1, n), y / Math.max(1, n)];
}

/**
 * As mesmas áreas de venda, em metros (u, v) no referencial do gramado: para os desenhos da compra
 * pela lista (sem mapa, sem internet).
 */
export function saleAreasPlan(spec: StadiumSpec, layout = new StadiumLayout(spec)) {
  const geo = geoFrame(spec);
  const fc = saleAreas(spec, layout);
  return fc.features.map((f) => ({
    properties: f.properties,
    kind: String(f.properties.kind),
    points:
      f.geometry.type === 'Polygon'
        ? (f.geometry.coordinates[0] as LngLat[]).map((c) => geo.toUV(c))
        : [geo.toUV(f.geometry.coordinates as LngLat)],
  }));
}
