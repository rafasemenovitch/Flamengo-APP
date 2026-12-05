/**
 * Layout das arquibancadas a partir da especificação: contornos, fileiras e a posição de cada
 * cadeira. É a fonte única da numeração. A cena 3D, a lista acessível, a ocupação demonstrativa
 * e os testes chamam estas funções, então a cadeira "104:K:12" é a mesma em todo lugar.
 *
 * Genérico: nada aqui conhece um estádio específico.
 */
import type { Block, SeatKind, SeatPlace, Shape, StadiumSpec, Tier } from './types';

const RAD = Math.PI / 180;
const mod360 = (x: number) => ((x % 360) + 360) % 360;

/** Distância da origem ao contorno na direção φ (graus). */
export function shapeRadius(shape: Shape, phi: number): number {
  const f = phi * RAD;
  const c = Math.cos(f),
    s = Math.sin(f);
  switch (shape.kind) {
    case 'superellipse':
      return (Math.abs(c / shape.a) ** shape.n + Math.abs(s / shape.b) ** shape.n) ** (-1 / shape.n);
    case 'roundedRect': {
      // Raio até um retângulo (±a, ±b) com cantos arredondados de raio r.
      const { a, b } = shape;
      const r = Math.min(shape.r, a, b);
      const ac = Math.abs(c),
        as = Math.abs(s);
      const tRect = Math.min(ac > 1e-9 ? a / ac : Infinity, as > 1e-9 ? b / as : Infinity);
      const x = ac * tRect,
        y = as * tRect;
      if (x <= a - r || y <= b - r) return tRect;
      // interseção do raio com o círculo do canto (centro em a−r, b−r)
      const cx = a - r,
        cy = b - r;
      const B = ac * cx + as * cy;
      const C = cx * cx + cy * cy - r * r;
      return B + Math.sqrt(Math.max(0, B * B - C));
    }
    case 'radial': {
      const n = shape.radii.length;
      const x = (mod360(phi) / 360) * n;
      const i = Math.floor(x) % n;
      const k = x - Math.floor(x);
      return shape.radii[i]! * (1 - k) + shape.radii[(i + 1) % n]! * k;
    }
  }
}

export const polar = (phi: number, r: number) => ({ u: r * Math.cos(phi * RAD), v: r * Math.sin(phi * RAD) });
export const phiOf = (u: number, v: number) => mod360(Math.atan2(v, u) / RAD);

/** Tamanho (graus) de uma faixa angular no sentido indicado. Faixa vazia vale a volta inteira. */
export function spanLength(span: { from: number; to: number; dir: 'cw' | 'ccw' }) {
  const d = span.dir === 'ccw' ? mod360(span.from - span.to) : mod360(span.to - span.from);
  return d === 0 ? 360 : d;
}
/** Ângulo na fração t (0..1) da faixa. */
export function spanAt(span: { from: number; to: number; dir: 'cw' | 'ccw' }, t: number) {
  const len = spanLength(span) * t;
  return mod360(span.dir === 'ccw' ? span.from - len : span.from + len);
}
/** φ está dentro da faixa? */
export function inSpan(span: { from: number; to: number; dir: 'cw' | 'ccw' }, phi: number) {
  const d = span.dir === 'ccw' ? mod360(span.from - phi) : mod360(phi - span.from);
  return d <= spanLength(span) + 1e-9;
}

/** Letras de fileira: A–Z, depois AA, BB … ZZ (como nas placas dos vomitórios). */
export function rowLabel(index: number, mode: 'letras' | 'numeros' = 'letras') {
  if (mode === 'numeros') return String(index + 1);
  const L = String.fromCharCode(65 + (index % 26));
  return index < 26 ? L : L + L;
}

export class StadiumLayout {
  readonly tiers: Map<string, Tier>;
  private frontCache = new Map<string, Float64Array>();
  private seatCache = new Map<string, SeatPlace[]>();
  /** Bloco anterior no mesmo anel (para a escada que fica entre os dois). */
  private prevStairs = new Map<string, number>();

  constructor(readonly spec: StadiumSpec) {
    this.tiers = new Map(spec.tiers.map((t) => [t.id, t]));
    for (const b of spec.blocks) {
      const prev = spec.blocks.find(
        (o) => o.tierId === b.tierId && o.id !== b.id && Math.abs(mod360(o.span.to) - mod360(b.span.from)) < 0.01
      );
      this.prevStairs.set(b.id, prev?.stairsAfter ?? 0);
    }
  }

  tier(id: string): Tier {
    const t = this.tiers.get(id);
    if (!t) throw new Error(`anel desconhecido: ${id}`);
    return t;
  }

  /** Raio da borda frontal do anel em φ (tabela de 0,1° para não recalcular cadeias de offset). */
  front(tierId: string, phi: number): number {
    let table = this.frontCache.get(tierId);
    if (!table) {
      const t = this.tier(tierId);
      table = new Float64Array(3600);
      for (let i = 0; i < 3600; i++) {
        const p = i / 10;
        table[i] = 'shape' in t.front ? shapeRadius(t.front.shape, p) : this.front(t.front.offsetFrom, p) + t.front.offset;
      }
      this.frontCache.set(tierId, table);
    }
    const x = mod360(phi) * 10;
    const i = Math.floor(x) % 3600;
    const k = x - Math.floor(x);
    return table[i]! * (1 - k) + table[(i + 1) % 3600]! * k;
  }

  /** Distância radial do início da fileira r (0 = primeira) à borda frontal, com corredores. */
  rowOffset(tier: Tier, r: number) {
    let off = r * tier.rowDepth;
    for (const a of tier.aisles) if (r >= a.afterRow) off += a.width;
    return off;
  }
  /** Profundidade total do anel (m). */
  depth(tier: Tier) {
    return this.rowOffset(tier, tier.rows);
  }
  /** Altura do piso da fileira r. */
  rowHeight(tier: Tier, r: number) {
    return tier.frontHeight + r * tier.riser;
  }
  /** Raio do centro do assento da fileira r em φ. */
  seatRadius(tier: Tier, r: number, phi: number) {
    return this.front(tier.id, phi) + this.rowOffset(tier, r) + tier.rowDepth * 0.55;
  }
  /** Raio do fundo do anel em φ. */
  back(tierId: string, phi: number) {
    const t = this.tier(tierId);
    return this.front(tierId, phi) + this.depth(t);
  }

  /**
   * Amostra a linha dos assentos da fileira r ao longo da faixa: pontos com o comprimento
   * acumulado (m). Passo angular pequeno para o comprimento sair preciso nas curvas.
   */
  rowPath(tier: Tier, r: number, span: Block['span'], step = 0.2) {
    const len = spanLength(span);
    const n = Math.max(2, Math.ceil(len / step));
    const pts: { phi: number; u: number; v: number; s: number }[] = [];
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const phi = spanAt(span, i / n);
      const { u, v } = polar(phi, this.seatRadius(tier, r, phi));
      if (i > 0) {
        const p = pts[i - 1]!;
        s += Math.hypot(u - p.u, v - p.v);
      }
      pts.push({ phi, u, v, s });
    }
    return pts;
  }

  /** Quantas cadeiras cabem no bloco antes do corte para a contagem oficial (sem vomitórios). */
  capacity(block: Pick<Block, 'tierId' | 'span' | 'stairsAfter'>, stairsBefore = 0) {
    const tier = this.tier(block.tierId);
    const w = this.spec.seat.width;
    let total = 0;
    for (let r = 0; r < tier.rows; r++) {
      const path = this.rowPath(tier, r, block.span, 0.5);
      const L = path[path.length - 1]!.s - stairsBefore / 2 - block.stairsAfter / 2;
      total += Math.max(0, Math.floor(L / w));
    }
    return total;
  }

  /** Todas as cadeiras do bloco, numeradas e cortadas para bater com `block.seats`. */
  seats(block: Block): SeatPlace[] {
    const cached = this.seatCache.get(block.id);
    if (cached) return cached;
    const tier = this.tier(block.tierId);
    const w = this.spec.seat.width;
    const before = (this.prevStairs.get(block.id) ?? 0) / 2;
    const after = block.stairsAfter / 2;

    type Slot = { r: number; s: number; phi: number; u: number; v: number; facing: number; gone?: boolean };
    const rows: Slot[][] = [];
    for (let r = 0; r < tier.rows; r++) {
      const path = this.rowPath(tier, r, block.span);
      const L = path[path.length - 1]!.s;
      const usable = L - before - after;
      const n = Math.max(0, Math.floor(usable / w));
      const pad = before + (usable - n * w) / 2;
      const slots: Slot[] = [];
      let j = 1;
      for (let i = 0; i < n; i++) {
        const s = pad + (i + 0.5) * w;
        while (j < path.length - 1 && path[j]!.s < s) j++;
        const a = path[j - 1]!,
          b = path[j]!;
        const k = (s - a.s) / Math.max(1e-9, b.s - a.s);
        const u = a.u + (b.u - a.u) * k,
          v = a.v + (b.v - a.v) * k;
        // normal para dentro (olhando o campo): perpendicular à tangente, do lado da origem
        let nu = -(b.v - a.v),
          nv = b.u - a.u;
        if (nu * -u + nv * -v < 0) {
          nu = -nu;
          nv = -nv;
        }
        slots.push({ r, s, phi: a.phi + (b.phi - a.phi) * k, u, v, facing: phiOf(nu, nv) });
      }
      // vomitórios: some a largura na fileira indicada e na seguinte
      for (const vo of block.vomitories)
        if (r === vo.row - 1 || r === vo.row) {
          const c = L * vo.at;
          for (const sl of slots) if (Math.abs(sl.s - c) < vo.width / 2 + w / 2) sl.gone = true;
        }
      rows.push(slots.filter((x) => !x.gone));
    }

    // corta o excesso pelas pontas das fileiras de trás, como nos cantos reais
    let excess = rows.reduce((t, x) => t + x.length, 0) - block.seats;
    if (excess < 0)
      throw new Error(`bloco ${block.id}: cabem ${block.seats + excess} cadeiras, a contagem pede ${block.seats}`);
    while (excess > 0) {
      let cut = false;
      for (let r = rows.length - 1; r >= 0 && excess > 0; r--) {
        const row = rows[r]!;
        if (row.length === 0) continue;
        row.pop();
        excess--;
        cut = true;
        if (excess > 0 && row.length > 0) {
          row.shift();
          excess--;
        }
      }
      if (!cut) throw new Error(`bloco ${block.id}: não foi possível cortar o excesso`);
    }

    const out: SeatPlace[] = [];
    rows.forEach((row, r) => {
      // "esquerda para a direita" de quem está sentado olhando o campo = φ decrescente
      const ordered = [...row].sort((a, b) => {
        const da = mod360(block.span.from - a.phi),
          db = mod360(block.span.from - b.phi);
        const ccwOrder = block.span.dir === 'ccw' ? da - db : db - da;
        return block.numbering.seats === 'esquerdaParaDireita' ? ccwOrder : -ccwOrder;
      });
      const label = rowLabel(r, block.numbering.rows);
      ordered.forEach((sl, i) => {
        const number = block.numbering.start + i;
        out.push({
          id: `${block.id}:${label}:${number}`,
          blockId: block.id,
          row: label,
          rowIndex: r,
          number,
          kind: 'comum',
          u: sl.u,
          v: sl.v,
          h: this.rowHeight(tier, r),
          phi: mod360(sl.phi),
          facing: sl.facing,
        });
      });
    });
    assignSpecial(out, block);
    this.seatCache.set(block.id, out);
    return out;
  }
}

/**
 * Lugares especiais (contagem do manual; posição demonstrativa): cadeirantes e acompanhantes
 * nas pontas da primeira fileira, obesos e acompanhantes nas pontas da última.
 */
function assignSpecial(seats: SeatPlace[], block: Block) {
  const byRow = new Map<number, SeatPlace[]>();
  for (const s of seats) byRow.set(s.rowIndex, [...(byRow.get(s.rowIndex) ?? []), s]);
  const rows = [...byRow.keys()].sort((a, b) => a - b);
  const take = (rowList: number[], kinds: [SeatKind, number][]) => {
    for (const r of rowList) {
      const row = byRow.get(r)!.filter((s) => s.kind === 'comum');
      const ends: SeatPlace[] = [];
      for (let i = 0; i < Math.ceil(row.length / 2); i++) {
        ends.push(row[i]!);
        if (row.length - 1 - i !== i) ends.push(row[row.length - 1 - i]!);
      }
      for (const [kind, count] of kinds) {
        let left = count - seats.filter((s) => s.kind === kind).length;
        while (left > 0 && ends.length) {
          ends.shift()!.kind = kind;
          left--;
        }
      }
    }
  };
  const sp = block.special;
  take(rows, [
    ['cadeirante', sp.cadeirante ?? 0],
    ['acompanhanteCadeirante', sp.acompanhanteCadeirante ?? 0],
  ]);
  take([...rows].reverse(), [
    ['obeso', sp.obeso ?? 0],
    ['acompanhanteObeso', sp.acompanhanteObeso ?? 0],
  ]);
}
