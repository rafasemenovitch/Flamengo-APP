/**
 * Ocupação demonstrativa das cadeiras e escolha automática de lugares. Determinística por partida:
 * a mesma partida mostra sempre o mesmo mapa. Genérica (nada de estádio específico).
 *
 * A ocupação é realista: o meio dos setores enche mais que as pontas, as fileiras do meio mais que
 * as da frente e do fundo, e os lugares ocupados vêm em grupos (quem compra junto senta junto).
 */
import { spanAt, StadiumLayout } from './layout';
import type { SeatPlace, StadiumSpec } from './types';

/** 0 livre, 1 ocupada, 2 reservada por outra pessoa (no meio de uma compra). */
export type SeatState = 0 | 1 | 2;
export type Scenario = 'normal' | 'lotado' | 'metade' | 'vazio';

export interface AvailabilityOptions {
  matchId: string;
  scenario?: Scenario;
  /** Setores esgotados (todas as cadeiras ocupadas). */
  soldOut?: string[];
  /** Clássico: atrás dos gols enche mais. */
  classic?: boolean;
}

export interface Availability {
  /** Estado de cada cadeira do bloco, na ordem de `layout.seats(block)`. */
  blocks: Record<string, Uint8Array>;
  /** Livres e total por setor (para "Sobram 38" e "poucos lugares"). */
  sectors: Record<string, { free: number; total: number }>;
  /** Camarotes vendidos. */
  boxesSold: Record<string, boolean>;
}

const BASE: Record<Scenario, number> = { normal: 0.7, lotado: 0.95, metade: 0.48, vazio: 0.05 };

/** Hash 0..1 de texto + números (FNV-1a com mistura final). */
export function hashSeed(text: string, ...n: number[]) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (const x of n) {
    h ^= x | 0;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const angDist = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Ângulo central de um setor (média circular ponderada pelos lugares). */
export function sectorCenterPhi(spec: StadiumSpec, sectorId: string) {
  let x = 0,
    y = 0;
  for (const b of spec.blocks)
    if (b.sectorId === sectorId) {
      const p = (spanAt(b.span, 0.5) * Math.PI) / 180;
      x += Math.cos(p) * b.seats;
      y += Math.sin(p) * b.seats;
    }
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Meia largura angular do setor (graus), para medir a centralidade. */
function sectorHalfWidth(spec: StadiumSpec, sectorId: string, center: number) {
  let w = 1;
  for (const b of spec.blocks)
    if (b.sectorId === sectorId) w = Math.max(w, angDist(b.span.from, center), angDist(b.span.to, center));
  return w;
}

export function generateAvailability(spec: StadiumSpec, layout: StadiumLayout, o: AvailabilityOptions): Availability {
  const base = BASE[o.scenario ?? 'normal'];
  const soldOut = new Set(o.soldOut ?? []);
  const blocks: Record<string, Uint8Array> = {};
  const sectors: Record<string, { free: number; total: number }> = {};
  const centers = new Map<string, { c: number; w: number }>();
  for (const s of spec.sectors) {
    const c = sectorCenterPhi(spec, s.id);
    centers.set(s.id, { c, w: sectorHalfWidth(spec, s.id, c) });
  }
  for (const b of spec.blocks) {
    const seats = layout.seats(b);
    const tier = layout.tier(b.tierId);
    const { c, w } = centers.get(b.sectorId)!;
    const blockMood = (hashSeed(o.matchId, b.seats, b.label.charCodeAt(0), b.label.length) - 0.5) * 0.16;
    const st = new Uint8Array(seats.length);
    let prev = false;
    let free = 0;
    seats.forEach((s, i) => {
      if (soldOut.has(b.sectorId)) {
        st[i] = 1;
        return;
      }
      if (i > 0 && seats[i - 1]!.rowIndex !== s.rowIndex) prev = false;
      const central = 1 - Math.min(1, angDist(s.phi, c) / w);
      const depth = tier.rows > 1 ? s.rowIndex / (tier.rows - 1) : 0.5;
      const rowPref = 1 - Math.abs(depth - 0.45) * 1.4;
      const behindGoal = o.classic && (Math.abs(Math.cos((s.phi * Math.PI) / 180)) > 0.85 ? 0.12 : 0);
      let p = base + 0.16 * (central - 0.5) + 0.07 * rowPref + blockMood + (behindGoal || 0);
      // em grupo: depois de uma ocupada, a seguinte tende a estar ocupada
      p = prev ? Math.min(0.985, p + 0.17) : Math.max(0.01, p - 0.17);
      const r = hashSeed(o.matchId, i, b.seats, s.rowIndex, s.number, b.id.length);
      const occupied = r < p;
      prev = occupied;
      if (occupied) st[i] = 1;
      else if (hashSeed(o.matchId, i, 7, b.seats) < 0.015) st[i] = 2;
      else free++;
    });
    blocks[b.id] = st;
    const sec = (sectors[b.sectorId] ??= { free: 0, total: 0 });
    sec.free += free;
    sec.total += seats.length;
  }
  const boxesSold: Record<string, boolean> = {};
  for (const bx of spec.boxes) boxesSold[bx.id] = !bx.capacity || hashSeed(o.matchId, bx.capacity, bx.id.length, bx.label.length) < base * 0.8;
  return { blocks, sectors, boxesSold };
}

/** Estado de uma cadeira pelo id `${bloco}:${fileira}:${número}`. */
export function seatState(layout: StadiumLayout, av: Availability, spec: StadiumSpec, seatId: string): SeatState {
  const blockId = seatId.slice(0, seatId.indexOf(':'));
  const block = spec.blocks.find((b) => b.id === blockId);
  if (!block) return 1;
  const i = layout.seats(block).findIndex((s) => s.id === seatId);
  return i < 0 ? 1 : ((av.blocks[blockId]?.[i] ?? 1) as SeatState);
}

/**
 * "Escolher para mim": os melhores lugares livres juntos (mesma fileira, números seguidos) para a
 * quantidade pedida, no setor. Melhor = mais central no setor e fileira perto do meio da
 * arquibancada. Vagas de cadeirante não entram (são escolhidas por quem precisa).
 */
export function bestSeats(spec: StadiumSpec, layout: StadiumLayout, av: Availability, sectorId: string, quantity: number): SeatPlace[] | null {
  const c = sectorCenterPhi(spec, sectorId);
  const w = sectorHalfWidth(spec, sectorId, c);
  let best: { score: number; seats: SeatPlace[] } | null = null;
  for (const b of spec.blocks) {
    if (b.sectorId !== sectorId) continue;
    const seats = layout.seats(b);
    const st = av.blocks[b.id];
    if (!st) continue;
    const tier = layout.tier(b.tierId);
    let run: SeatPlace[] = [];
    seats.forEach((s, i) => {
      const prev = run[run.length - 1];
      const ok = st[i] === 0 && s.kind !== 'cadeirante';
      if (!ok || (prev && (prev.rowIndex !== s.rowIndex || Math.abs(prev.number - s.number) !== 1))) run = [];
      if (!ok) return;
      run.push(s);
      if (run.length >= quantity) {
        const group = run.slice(run.length - quantity);
        const mid = group[Math.floor(group.length / 2)]!;
        const depth = tier.rows > 1 ? mid.rowIndex / (tier.rows - 1) : 0.5;
        const score = angDist(mid.phi, c) / w + Math.abs(depth - 0.4) * 0.9;
        if (!best || score < best.score) best = { score, seats: group };
      }
    });
  }
  return best ? (best as { seats: SeatPlace[] }).seats : null;
}

/**
 * Lugares juntos a partir da cadeira tocada: a melhor sequência livre de `quantity` na mesma
 * fileira que contém a cadeira (ou começa nela). null se não couber.
 */
export function seatsAround(layout: StadiumLayout, av: Availability, spec: StadiumSpec, seatId: string, quantity: number): SeatPlace[] | null {
  const blockId = seatId.slice(0, seatId.indexOf(':'));
  const block = spec.blocks.find((b) => b.id === blockId);
  if (!block) return null;
  const seats = layout.seats(block);
  const st = av.blocks[blockId];
  const i = seats.findIndex((s) => s.id === seatId);
  if (!st || i < 0 || st[i] !== 0) return null;
  const row = seats.map((s, k) => ({ s, k })).filter((x) => x.s.rowIndex === seats[i]!.rowIndex);
  const pos = row.findIndex((x) => x.k === i);
  let bestStart = -1,
    bestDist = Infinity;
  for (let start = Math.max(0, pos - quantity + 1); start <= pos; start++) {
    const group = row.slice(start, start + quantity);
    if (group.length < quantity || group.some((g) => st[g.k] !== 0)) continue;
    const d = Math.abs(start + (quantity - 1) / 2 - pos);
    if (d < bestDist) {
      bestDist = d;
      bestStart = start;
    }
  }
  return bestStart < 0 ? null : row.slice(bestStart, bestStart + quantity).map((x) => x.s);
}

/**
 * Grupo de `quantity` lugares juntos mais perto da cadeira tocada, no mesmo bloco (quando não cabe
 * um grupo que contenha a própria cadeira). Perto = poucas fileiras e poucos números de distância.
 */
export function nearestGroup(layout: StadiumLayout, av: Availability, spec: StadiumSpec, seatId: string, quantity: number): SeatPlace[] | null {
  const own = seatsAround(layout, av, spec, seatId, quantity);
  if (own) return own;
  const blockId = seatId.slice(0, seatId.indexOf(':'));
  const block = spec.blocks.find((b) => b.id === blockId);
  const st = av.blocks[blockId];
  if (!block || !st) return null;
  const seats = layout.seats(block);
  const ref = seats.find((s) => s.id === seatId);
  if (!ref) return null;
  let best: { d: number; group: SeatPlace[] } | null = null;
  let run: SeatPlace[] = [];
  seats.forEach((s, i) => {
    const prev = run[run.length - 1];
    const ok = st[i] === 0 && s.kind !== 'cadeirante';
    if (!ok || (prev && (prev.rowIndex !== s.rowIndex || Math.abs(prev.number - s.number) !== 1))) run = [];
    if (!ok) return;
    run.push(s);
    if (run.length >= quantity) {
      const group = run.slice(run.length - quantity);
      const mid = group[Math.floor(group.length / 2)]!;
      const d = Math.abs(mid.rowIndex - ref.rowIndex) * 4 + Math.abs(mid.number - ref.number);
      if (!best || d < best.d) best = { d, group };
    }
  });
  return best ? (best as { group: SeatPlace[] }).group : null;
}

/** Marca como ocupadas cadeiras já vendidas nesta sessão (compras do próprio torcedor). */
export function applyTaken(spec: StadiumSpec, layout: StadiumLayout, av: Availability, seatIds: string[]) {
  const byBlock = new Map<string, Set<string>>();
  for (const id of seatIds) {
    const b = id.slice(0, id.indexOf(':'));
    byBlock.set(b, (byBlock.get(b) ?? new Set()).add(id));
  }
  for (const [blockId, ids] of byBlock) {
    const block = spec.blocks.find((b) => b.id === blockId);
    const st = av.blocks[blockId];
    if (!block || !st) continue;
    layout.seats(block).forEach((s, i) => {
      if (ids.has(s.id) && st[i] === 0) {
        st[i] = 1;
        const sec = av.sectors[block.sectorId];
        if (sec) sec.free--;
      }
    });
  }
  return av;
}
