/**
 * Gera assets/stadiums/maracana/seatmap/stadium.spec.json a partir de:
 * - seatmap/tools/sources/maracana.ts (contagens do manual, regras de venda, fontes);
 * - contornos já pesquisados do Modo Maracanã (assets/stadiums/maracana/: venue, stadium, gates),
 *   só lidos, nunca alterados.
 *
 * Calibração: a contagem de cada bloco é a do manual (confirmada). O número de fileiras de cada
 * anel é o menor que acomoda todos os blocos, e o ângulo de cada bloco sai da contagem, de modo
 * que o gerador 3D produza exatamente o número oficial de cadeiras. A geometria dos anéis
 * (alturas, recuos e balanços) é estimada pelos cortes do manual e está marcada como tal.
 *
 * Uso: npx tsx seatmap/tools/build-spec.ts   (parte de `npm run seat:data`)
 */
import fs from 'node:fs';
import path from 'node:path';

import { parseStadiumSpec, type StadiumSpecInput } from '../../src/services/seatmap/schema';
import { StadiumLayout, phiOf, polar, spanAt, spanLength } from '../../src/services/seatmap/layout';
import type { Block, StadiumSpec, Tier } from '../../src/services/seatmap/types';
import * as M from './sources/maracana';

const ROOT = path.resolve(__dirname, '../..');
const MODO = path.join(ROOT, 'assets/stadiums/maracana');
const OUT = path.join(MODO, 'seatmap');
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(MODO, f), 'utf8'));

// ───────────────────────────────────────── referencial (o mesmo do Modo Maracanã)
const venue = read('venue.json');
const [lng0, lat0] = venue.center as [number, number];
const BEARING: number = venue.pitchBearing;
const KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
const KY = 110540;
const Br = (BEARING * Math.PI) / 180;
export function toUV([lng, lat]: [number, number]) {
  const x = (lng - lng0) * KX,
    y = (lat - lat0) * KY;
  return [x * Math.sin(Br) + y * Math.cos(Br), x * Math.cos(Br) - y * Math.sin(Br)] as [number, number];
}

const stadium = read('stadium.geojson');
const feature = (kind: string) => stadium.features.find((f: any) => f.properties.kind === kind);

/** Raio por grau de um anel de polígono (interseção do raio com as arestas). */
function radialOf(ring: [number, number][], pick: 'max' | 'min') {
  const pts = ring.map(toUV);
  return Array.from({ length: 360 }, (_, deg) => {
    const f = (deg * Math.PI) / 180;
    const dx = Math.cos(f),
      dy = Math.sin(f);
    const hits: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i]!,
        [x2, y2] = pts[i + 1]!;
      const ex = x2 - x1,
        ey = y2 - y1;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (x1 * ey - y1 * ex) / den;
      const s = (x1 * dy - y1 * dx) / den;
      if (t > 0 && s >= 0 && s <= 1) hits.push(t);
    }
    return hits.length ? (pick === 'max' ? Math.max(...hits) : Math.min(...hits)) : NaN;
  });
}
function cleanRadial(radii: number[], maxR: number, win = 6) {
  const r = radii.map((x) => (Number.isFinite(x) && x < maxR ? x : NaN));
  for (let d = 0; d < 360; d++)
    if (Number.isNaN(r[d])) {
      let a = d,
        b = d;
      while (Number.isNaN(r[(a + 359) % 360]!)) a = (a + 359) % 360;
      while (Number.isNaN(r[(b + 1) % 360]!)) b = (b + 1) % 360;
      const ra = r[(a + 359) % 360]!,
        rb = r[(b + 1) % 360]!;
      const span = ((b - a + 360) % 360) + 2,
        k = ((d - a + 360) % 360) + 1;
      r[d] = ra + ((rb - ra) * k) / span;
    }
  return r.map((_, d) => {
    let s = 0;
    for (let k = -win; k <= win; k++) s += r[(d + k + 360) % 360]!;
    return Math.round((s / (2 * win + 1)) * 10) / 10;
  });
}

const outline = feature('outline').geometry.coordinates[0] as [number, number][];
/**
 * Fachada sem as rampas monumentais, pelo mesmo método do Modo Maracanã: mediana dos raios dos
 * vértices do contorno a ±14° de cada grau (raio < 185 m), depois suavizada.
 */
function facadeRadial() {
  const samples = outline.map(toUV).map(([u, v]) => ({ phi: phiOf(u, v), r: Math.hypot(u, v) })).filter((s) => s.r < 185);
  const angDist = (a: number, c: number) => Math.abs(((a - c + 540) % 360) - 180);
  const table = Array.from({ length: 360 }, (_, deg) => {
    const near = samples.filter((s) => angDist(s.phi, deg) <= 14).map((s) => s.r).sort((a, c) => a - c);
    return near.length ? near[Math.floor(near.length / 2)]! : NaN;
  });
  return cleanRadial(table, 185);
}
const FACADE = facadeRadial();
const roof = feature('roof').geometry.coordinates;
const ROOF_OUTER = cleanRadial(radialOf(roof[0], 'max'), 185, 3);
const ROOF_INNER = cleanRadial(radialOf(roof[1], 'min'), 185, 3);

// ───────────────────────────────────────── anéis (geometria estimada pelos cortes do manual)
const SEAT_W = 0.5;
const BOWL_FRONT = { kind: 'superellipse' as const, a: 52.5 + 22, b: 34 + 6.5, n: 2.6 };

type TierPlan = {
  id: string;
  level: string;
  label: string;
  span?: Block['span'];
  /** Recuo da borda frontal em relação ao fundo do anel de referência (negativo = balanço). */
  front: { shape: typeof BOWL_FRONT } | { after: string; gap: number };
  /** Altura da primeira fileira, ou 'continua' para seguir a inclinação do anel de referência. */
  frontHeight: number | 'continua';
  /** Altura final (o espelho sai das fileiras) ou o espelho fixo. */
  rise: { top: number } | { riser: number };
  rowDepth: number;
  vomitoryAt: number;
  blocks: M.ManualBlock[];
  note: string;
};

const ccw = (from: number, to: number) => ({ from, to, dir: 'ccw' as const });
/** Faixas dos anéis superiores: Norte e Sul dobram os cantos (Fig. 12); Leste e Oeste ficam na reta. */
const UPPER = { norte: [52, -52], leste: [128, 52], sul: [232, 128], oeste: [302, 238] } as const;
const UPPER_RISER = 0.4;

const PLANS: TierPlan[] = [
  {
    id: 'inferior', level: '1', label: 'Anel inferior', front: { shape: BOWL_FRONT },
    frontHeight: 1.6, rise: { top: 11.5 }, rowDepth: 0.8, vomitoryAt: 0.78, blocks: M.LEVEL1,
    note: 'Borda frontal pelo manual (tabela 2 e Fig. 21); altura final ~11 m pelos cortes (Figs. 14 e 15). Vomitório entre BB e CC (Fig. 20).',
  },
  {
    id: 'sul-2', level: '2', label: 'Sul superior, nível 2', span: ccw(...UPPER.sul),
    front: { after: 'inferior', gap: 1.5 }, frontHeight: 13.5, rise: { riser: UPPER_RISER }, rowDepth: 0.82, vomitoryAt: 0.5,
    blocks: M.LEVEL2_SUL, note: 'Anel superior contínuo com o nível 5, acima do corredor do nível 2 (estimado).',
  },
  {
    id: 'norte-2', level: '2', label: 'Norte superior, nível 2', span: ccw(...UPPER.norte),
    front: { after: 'inferior', gap: 1.5 }, frontHeight: 13.5, rise: { riser: UPPER_RISER }, rowDepth: 0.82, vomitoryAt: 0.5,
    blocks: M.LEVEL2_NORTE, note: 'Anel superior contínuo com o nível 5, acima do corredor do nível 2 (estimado).',
  },
  {
    id: 'leste-3', level: '3', label: 'Leste superior, nível 3', span: ccw(...UPPER.leste),
    front: { after: 'inferior', gap: 8.5 }, frontHeight: 15, rise: { riser: UPPER_RISER }, rowDepth: 0.82, vomitoryAt: 0.4,
    blocks: M.LEVEL3_LESTE, note: 'Atrás e acima dos camarotes Leste do nível 2 (estimado).',
  },
  {
    id: 'oeste-5', level: '5', label: 'Oeste, nível 5 (cativas)', span: ccw(...UPPER.oeste),
    front: { after: 'inferior', gap: 9.5 }, frontHeight: 19.5, rise: { riser: UPPER_RISER }, rowDepth: 0.85, vomitoryAt: 0.4,
    blocks: M.LEVEL5_OESTE, note: 'Acima dos camarotes Oeste dos níveis 2 e 3 (estimado).',
  },
  {
    id: 'sul-5', level: '5', label: 'Sul superior, nível 5', span: ccw(...UPPER.sul),
    front: { after: 'sul-2', gap: 1.6 }, frontHeight: 'continua', rise: { riser: UPPER_RISER }, rowDepth: 0.82, vomitoryAt: 0.5,
    blocks: M.LEVEL5_SUL, note: 'Fileiras de cima do anel superior, atrás do corredor do nível 5 (estimado).',
  },
  {
    id: 'norte-5', level: '5', label: 'Norte superior, nível 5', span: ccw(...UPPER.norte),
    front: { after: 'norte-2', gap: 1.6 }, frontHeight: 'continua', rise: { riser: UPPER_RISER }, rowDepth: 0.82, vomitoryAt: 0.5,
    blocks: M.LEVEL5_NORTE, note: 'Fileiras de cima do anel superior, atrás do corredor do nível 5 (estimado).',
  },
];

const STAIRS = 1.2;
const FENCE = 0.5;
const VOM_WIDTH = 1.8;

const tiers: Tier[] = [];
const blocks: Block[] = [];

function makeTier(p: TierPlan, rows: number, parentDepth: number, parent?: Tier): Tier {
  const frontHeight =
    p.frontHeight === 'continua' ? round(parent!.frontHeight + parent!.rows * parent!.riser + 0.6, 2) : p.frontHeight;
  const riser = 'riser' in p.rise ? p.rise.riser : round((p.rise.top - frontHeight) / rows, 3);
  return {
    id: p.id,
    level: p.level,
    label: p.label,
    front: 'shape' in p.front ? { shape: p.front.shape } : { offsetFrom: p.front.after, offset: round(parentDepth + p.front.gap, 2) },
    span: p.span,
    frontHeight,
    frontWall: 1.1,
    rows,
    rowDepth: p.rowDepth,
    riser,
    aisles: [],
    backWall: 2.5,
    source: ['manual2019', 'modoMaracana'],
    confidence: 'estimado',
    note: p.note,
  };
}
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** Monta os blocos de um anel para `rows` fileiras: ângulos pela contagem. */
function fitBlocks(layout: StadiumLayout, tier: Tier, plan: TierPlan): Block[] | null {
  const span = tier.span ?? ccw(310, 310);
  const total = spanLength(span);
  const steps = Math.ceil(total / 0.05);
  // cadeiras por grau ao longo da faixa (soma das fileiras)
  const dens: number[] = [];
  for (let i = 0; i < steps; i++) {
    const a = spanAt(span, i / steps),
      bb = spanAt(span, (i + 1) / steps);
    let d = 0;
    for (let r = 0; r < tier.rows; r++) {
      const p = polar(a, layout.seatRadius(tier, r, a)),
        q = polar(bb, layout.seatRadius(tier, r, bb));
      d += Math.hypot(q.u - p.u, q.v - p.v) / SEAT_W;
    }
    dens.push(d);
  }
  const available = dens.reduce((s, x) => s + x, 0);
  const list = plan.blocks;
  const stairsAfter = list.map((b, i) => {
    const next = list[i + 1] ?? (tier.span ? undefined : list[0]);
    if (!next) return 0;
    return next.label === b.label || next.sector !== b.sector ? FENCE : STAIRS;
  });
  const stairsBefore = list.map((_, i) => (i > 0 ? stairsAfter[i - 1]! : tier.span ? 0 : stairsAfter[list.length - 1]!));
  const vomRow = Math.max(1, Math.round(tier.rows * plan.vomitoryAt));
  const hasVom = (b: M.ManualBlock) => b.seats >= 150 && tier.rows >= 6;
  const need = list.map(
    (b, i) =>
      b.seats +
      tier.rows * 0.6 +
      ((stairsBefore[i]! + stairsAfter[i]!) / 2 / SEAT_W) * tier.rows +
      (hasVom(b) ? 2 * (VOM_WIDTH / SEAT_W + 1) : 0)
  );
  const needed = need.reduce((s, x) => s + x, 0);
  if (needed > available) return null;
  const scale = available / needed;
  // cortes pelo acumulado
  const out: Block[] = [];
  let acc = 0,
    i = 0,
    start = span.from;
  for (let k = 0; k < list.length; k++) {
    const target = need.slice(0, k + 1).reduce((s, x) => s + x, 0) * scale;
    while (i < steps && acc + dens[i]! <= target) acc += dens[i++]!;
    const frac = i < steps ? (target - acc) / dens[i]! : 0;
    const end = k === list.length - 1 ? span.to : spanAt(span, (i + frac) / steps);
    const m = list[k]!;
    const [ob, aob, cad, acad] = m.special ?? [0, 0, 0, 0];
    out.push({
      id: `${m.label}${list.filter((x) => x.label === m.label).length > 1 ? `-${m.sector}` : ''}`,
      label: m.label,
      tierId: tier.id,
      sectorId: m.sector,
      span: { from: round(start, 4), to: round(end, 4), dir: 'ccw' },
      seats: m.seats,
      special: { obeso: ob, acompanhanteObeso: aob, cadeirante: cad, acompanhanteCadeirante: acad },
      stairsAfter: stairsAfter[k]!,
      numbering: { rows: 'letras', seats: 'esquerdaParaDireita', start: 1 },
      vomitories: hasVom(m) ? [{ at: 0.5, row: vomRow, width: VOM_WIDTH }] : [],
      source: ['manual2019'],
      confidence: 'confirmado',
      note: 'Contagem do manual; fileiras, numeração e posição dos especiais são demonstrativas.',
    });
    start = end;
  }
  return out;
}

function partialSpec(extraTiers: Tier[], extraBlocks: Block[]): StadiumSpec {
  return { tiers: [...tiers, ...extraTiers], blocks: [...blocks, ...extraBlocks], seat: { width: SEAT_W } } as unknown as StadiumSpec;
}

const report: string[] = [];
for (const plan of PLANS) {
  let done = false;
  for (let rows = 6; rows <= 52 && !done; rows++) {
    const parent = 'after' in plan.front ? tiers.find((t) => t.id === (plan.front as { after: string }).after)! : undefined;
    const parentDepth = parent ? new StadiumLayout(partialSpec([], [])).depth(parent) : 0;
    const tier = makeTier(plan, rows, parentDepth, parent);
    const layout = new StadiumLayout(partialSpec([tier], []));
    const bl = fitBlocks(layout, tier, plan);
    if (!bl) {
      if (process.env.DEBUG) console.log(plan.id, rows, "sem espaço");
      continue;
    }
    try {
      const check = new StadiumLayout(partialSpec([tier], bl));
      for (const b of bl) check.seats(b);
    } catch (e) {
      if (process.env.DEBUG) console.log(plan.id, rows, (e as Error).message);
      continue;
    }
    tiers.push(tier);
    blocks.push(...bl);
    done = true;
    const L = new StadiumLayout(partialSpec([], []));
    const rake = (Math.atan(tier.riser / tier.rowDepth) * 180) / Math.PI;
    let worst = -Infinity,
      worstPhi = 0;
    const span = tier.span ?? ccw(0, 0);
    for (let k = 0; k <= 100; k++) {
      const phi = spanAt(span, k / 100);
      const clear = L.back(tier.id, phi) - (FACADE[Math.round(((phi % 360) + 360) % 360) % 360]! - 12);
      if (clear > worst) {
        worst = clear;
        worstPhi = phi;
      }
    }
    report.push(
      `${tier.id.padEnd(9)} ${String(rows).padStart(2)} fileiras  degrau ${tier.rowDepth} × ${tier.riser} m  ` +
        `altura ${tier.frontHeight}–${(tier.frontHeight + rows * tier.riser).toFixed(1)} m  inclinação ${rake.toFixed(1)}°  profundidade ${L.depth(tier).toFixed(1)} m  ` +
        `fundo vs fachada−12 m: ${worst > 0 ? '+' : ''}${worst.toFixed(1)} m (φ ${worstPhi.toFixed(0)}°)`
    );
  }
  if (!done) throw new Error(`não coube: ${plan.id}`);
}

// ───────────────────────────────────────── camarotes
const lay = new StadiumLayout(partialSpec([], []));
const inferiorDepth = lay.depth(tiers.find((t) => t.id === 'inferior')!);
function boxRow(
  list: [string, number][],
  sectorId: string,
  level: string,
  span: Block['span'],
  floor: number,
  offset: number,
  total: number
) {
  const sum = list.reduce((s, [, n]) => s + n, 0);
  if (sum !== total) throw new Error(`${sectorId}: soma ${sum} ≠ ${total}`);
  // Espaço sem lotação publicada (lounge) ocupa a largura de três camarotes médios.
  const width = (n: number) => n || (3 * sum) / list.length;
  const widthSum = list.reduce((s, [, n]) => s + width(n), 0);
  let acc = 0;
  return list.map(([id, n]) => {
    const from = spanAt(span, acc / widthSum);
    acc += width(n);
    const to = spanAt(span, acc / widthSum);
    const kind = id.startsWith('tribuna') ? ('tribuna' as const) : id.startsWith('lounge') ? ('lounge' as const) : ('camarote' as const);
    const label = kind === 'tribuna' ? 'Tribuna de Honra' : kind === 'lounge' ? 'Lounge Bossa Nova' : `Camarote ${id}`;
    return {
      id: `cam-${level}-${id}`,
      label,
      sectorId,
      level,
      span: { from: round(from, 4), to: round(to, 4), dir: 'ccw' as const },
      ring: { tierId: 'inferior', offset: round(offset, 2), depth: 6.5 },
      floor,
      height: 3.2,
      capacity: n,
      kind,
      source: ['manual2019'],
      confidence: 'fonte_unica' as const,
      note: 'Lotação do manual (Mapa de Assentos 5); posição pela ordem da numeração, estimada.',
    };
  });
}
const boxes = [
  ...boxRow(M.BOXES_OESTE_2, 'camarotes-oeste-2', '2', ccw(296, 244), 12, inferiorDepth + 0.6, M.MANUAL_TOTALS.camarotesOeste2),
  ...boxRow(M.BOXES_OESTE_3, 'camarotes-oeste-3', '3', ccw(294, 246), 15.6, inferiorDepth + 1.6, M.MANUAL_TOTALS.camarotesOeste3),
  ...boxRow(M.BOXES_LESTE_2, 'camarotes-leste-2', '2', ccw(116, 64), 12, inferiorDepth + 0.6, M.MANUAL_TOTALS.camarotesLeste2),
];

// ───────────────────────────────────────── portões (posição do Modo Maracanã)
const gatesGeo = read('gates.geojson');
const gates = gatesGeo.features
  .filter((f: any) => f.properties.kind === 'gate')
  .map((f: any) => {
    const [u, v] = toUV(f.geometry.coordinates);
    return {
      id: f.properties.id,
      name: f.properties.name,
      angle: round(phiOf(u, v), 1),
      source: ['modoMaracana'],
      confidence: 'confirmado' as const,
    };
  });

// ───────────────────────────────────────── conferência das contagens
const sumOf = (list: M.ManualBlock[]) => list.reduce((s, b) => s + b.seats, 0);
const checks: [string, number, number][] = [
  ['nível 1', sumOf(M.LEVEL1), M.MANUAL_TOTALS.level1],
  ['nível 2 Sul', sumOf(M.LEVEL2_SUL), M.MANUAL_TOTALS.level2Sul],
  ['nível 2 Norte', sumOf(M.LEVEL2_NORTE), M.MANUAL_TOTALS.level2Norte],
  ['nível 3', sumOf(M.LEVEL3_LESTE), M.MANUAL_TOTALS.level3],
  ['nível 5 Oeste', sumOf(M.LEVEL5_OESTE), M.MANUAL_TOTALS.level5Oeste],
  ['nível 5 Sul', sumOf(M.LEVEL5_SUL), M.MANUAL_TOTALS.level5Sul],
  ['nível 5 Norte', sumOf(M.LEVEL5_NORTE), M.MANUAL_TOTALS.level5Norte],
];
for (const [name, got, want] of checks) if (got !== want) throw new Error(`${name}: transcrição soma ${got}, manual diz ${want}`);
const seatsTotal = blocks.reduce((s, b) => s + b.seats, 0) + boxes.reduce((s, b) => s + b.capacity, 0);
if (seatsTotal !== M.MANUAL_TOTALS.estadio) throw new Error(`total ${seatsTotal} ≠ ${M.MANUAL_TOTALS.estadio}`);

// ───────────────────────────────────────── especificação
const spec: StadiumSpecInput = {
  schemaVersion: 1,
  id: 'maracana',
  name: 'Maracanã',
  city: 'Rio de Janeiro',
  capacity: M.MANUAL_TOTALS.estadio,
  bearing: BEARING,
  latitude: lat0,
  longitude: lng0,
  sides: [
    { id: 'norte', name: 'Norte', from: -50, to: 50 },
    { id: 'leste', name: 'Leste', from: 50, to: 130 },
    { id: 'sul', name: 'Sul', from: 130, to: 230 },
    { id: 'oeste', name: 'Oeste', from: 230, to: 310 },
  ],
  pitch: {
    length: 105,
    width: 68,
    runoff: { ends: 22, sides: 6.5 },
    stripes: 18,
    goal: { width: 7.32, height: 2.44, depth: 2 },
    benches: [
      { u: 12, v: -38.5, length: 9 },
      { u: -12, v: -38.5, length: 9 },
    ],
    // Manual 2019, Fig. 15 (área total do campo): a boca do túnel no meio-campo, entre os dois
    // bancos, saindo de baixo da arquibancada; Fig. 14: a área de competição (vestiários e acesso ao
    // gramado) fica do lado do Hall da Tribuna de Honra, o Oeste. Largura estimada pela figura.
    tunnel: {
      u: 0,
      v: -40.5,
      width: 5,
      source: ['manual2019'],
      confidence: 'fonte_unica',
      note: 'Manual da Instalação (2019), Fig. 14 e 15: meio-campo, lado Oeste, entre os bancos. Largura estimada.',
    },
    source: ['manual2019', 'modoMaracana'],
    confidence: 'confirmado',
    note: '105 × 68 m (Fig. 16). Bancos de reservas do lado Oeste, nos dois lados do túnel (Fig. 15); posição estimada.',
  },
  bowlFront: {
    shape: BOWL_FRONT,
    source: ['manual2019', 'modoMaracana'],
    confidence: 'fonte_unica',
    note: '6,5 m das laterais (tabela 2) e ~22 m atrás dos gols (Fig. 21), em superelipse.',
  },
  facade: {
    shape: { kind: 'radial', radii: FACADE },
    height: 31,
    source: ['osm', 'modoMaracana'],
    confidence: 'confirmado',
    note: 'Anel externo do OSM sem as rampas monumentais. Altura pela viga de coroamento (28,5–31 m, estimada).',
  },
  tiers,
  sectors: M.SECTORS.map((s) => ({
    id: s.id,
    name: s.name,
    ticketName: s.ticketName,
    side: s.side,
    level: s.level,
    kind: s.kind,
    seatingRule: s.seatingRule,
    purchasable: s.purchasable,
    requiresBiometry: s.purchasable,
    commerceSectorId: s.commerceSectorId,
    gates: s.gates,
    ramps: s.gates.map((g) => `rampa-${g.toLowerCase()}`),
    extras: s.extras ?? [],
    source: [...s.source],
    confidence: s.confidence,
    note: s.note,
  })),
  blocks,
  boxes,
  seat: {
    width: SEAT_W,
    depth: 0.44,
    backHeight: 0.4,
    palette: [
      { color: '#F2B705', name: 'amarelo' },
      { color: '#1F4E9E', name: 'azul' },
      { color: '#3F7CC4', name: 'azul-claro' },
      { color: '#E9ECEF', name: 'branco' },
    ],
    mix: {
      inferior: { front: [0.72, 0.14, 0.09, 0.05], back: [0.12, 0.42, 0.3, 0.16] },
      'sul-2': { front: [0.2, 0.42, 0.26, 0.12], back: [0.05, 0.45, 0.3, 0.2] },
      'norte-2': { front: [0.2, 0.42, 0.26, 0.12], back: [0.05, 0.45, 0.3, 0.2] },
      'leste-3': { front: [0.18, 0.44, 0.26, 0.12], back: [0.04, 0.44, 0.3, 0.22] },
      'oeste-5': { front: [0.1, 0.45, 0.28, 0.17], back: [0.04, 0.42, 0.3, 0.24] },
      'sul-5': { front: [0.06, 0.44, 0.3, 0.2], back: [0.03, 0.4, 0.3, 0.27] },
      'norte-5': { front: [0.06, 0.44, 0.3, 0.2], back: [0.03, 0.4, 0.3, 0.27] },
    },
    source: ['wikipedia'],
    confidence: 'fonte_unica',
    note: '"amarelo próximo do campo, seguido por tons de azul e branco, distribuídos quase aleatoriamente". Tons e pesos estimados.',
  },
  roof: {
    inner: { kind: 'radial', radii: ROOF_INNER },
    outer: { kind: 'radial', radii: ROOF_OUTER },
    outerHeight: 35,
    innerHeight: 32,
    ribs: 60,
    membrane: { color: '#F4F2EC', translucency: 0.25 },
    source: ['osm', 'modoMaracana', 'sbp', 'wikipedia'],
    confidence: 'fonte_unica',
    note: 'Contornos do OSM; membrana de fibra de vidro com PTFE em anel de compressão e cabos (sbp). Alturas estimadas.',
  },
  rim: {
    width: 3.2,
    color: '#F3F1EC',
    exterior: { color: '#D9D5CC', batter: 0.32, pilasters: 60 },
    source: ['modoMaracana'],
    confidence: 'estimado',
    note: 'Acabamento da cena de compra (sem a cobertura): anel branco no topo e fachada baixa com as 60 pilastras dos eixos estruturais.',
  },
  scene: { roof: false, surroundings: false },
  columns: {
    count: 60,
    startAngle: 270,
    width: 2.4,
    depth: 3,
    source: ['manual2019', 'modoMaracana'],
    confidence: 'fonte_unica',
    note: 'Eixos P00–P59 a cada 6° (Fig. 10); seção estimada.',
  },
  ledBoards: { offset: 4.5, height: 0.9, source: ['modoMaracana'], confidence: 'estimado', note: 'Faixas genéricas, sem marca.' },
  floodlights: { count: 240, source: ['sbp'], confidence: 'estimado', note: 'Refletores na borda interna da cobertura.' },
  screens: [
    { angle: 0, width: 22, height: 8, source: ['modoMaracana'], confidence: 'estimado' },
    { angle: 180, width: 22, height: 8, source: ['modoMaracana'], confidence: 'estimado' },
  ],
  gates,
  visitorPresets: Object.fromEntries(
    Object.entries(M.VISITOR_PRESETS).map(([k, v]) => [k, { label: v.label, sectorIds: v.sectorIds }])
  ),
  defaultVisitorPreset: 'sul-superior',
};

const parsed = parseStadiumSpec(spec);
// confere que o layout gera exatamente a contagem oficial de cada bloco
const final = new StadiumLayout(parsed);
let generated = 0;
for (const b of parsed.blocks) generated += final.seats(b).length;
generated += parsed.boxes.reduce((s, x) => s + x.capacity, 0);
if (generated !== M.MANUAL_TOTALS.estadio) throw new Error(`gerado ${generated} ≠ ${M.MANUAL_TOTALS.estadio}`);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'stadium.spec.json'), JSON.stringify(parsed, null, 1) + '\n');
console.log(report.join('\n'));
console.log(
  `ok stadium.spec.json: ${parsed.blocks.length} blocos, ${parsed.boxes.length} camarotes, ` +
    `${generated.toLocaleString('pt-BR')} lugares gerados (manual: ${M.MANUAL_TOTALS.estadio.toLocaleString('pt-BR')})`
);
