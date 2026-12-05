/**
 * Arquibancadas a partir da especificação: para cada anel, degraus (piso e espelho) ao longo
 * da faixa angular, com as escadas entre os blocos, a mureta da frente, a laje de baixo dos anéis
 * suspensos, a parede do fundo e as cabeceiras. A oclusão ambiente é assada por vértice.
 */
import * as THREE from 'three';

import { StadiumLayout, inSpan, shapeRadius, spanAt, spanLength } from '../../../src/services/seatmap/layout';
import type { Block, StadiumSpec, Tier } from '../../../src/services/seatmap/types';
import { bowlMaterial, concreteMaterial } from '../materials';
import type { Quality } from '../quality';
import { MeshBuilder, RAD, hashString, mod360, polarWorld } from '../world';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Altura aproximada da face de baixo da membrana em (φ, r): sem o caimento dos gomos. */
function roofUnderside(spec: StadiumSpec, phi: number, r: number) {
  const roof = spec.scene.roof ? spec.roof : undefined;
  if (!roof) return Infinity;
  const a = shapeRadius(roof.inner, phi),
    b = shapeRadius(roof.outer, phi);
  const t = Math.min(1, Math.max(0, (r - a) / (b - a)));
  return roof.innerHeight + (roof.outerHeight - roof.innerHeight) * t ** 0.85 - 0.9;
}

export class AmbientOcclusion {
  constructor(
    private spec: StadiumSpec,
    private layout: StadiumLayout
  ) {}
  /** Fração da luz do céu que chega ao ponto (φ, r, h): cobertura e anéis suspensos por cima. */
  at(phi: number, r: number, h: number, selfTier?: string) {
    let ao = 1;
    const roof = this.spec.scene.roof ? this.spec.roof : undefined;
    if (roof) {
      const rin = shapeRadius(roof.inner, phi);
      if (r > rin) ao *= 1 - 0.34 * smooth(0, 24, r - rin);
    }
    for (const t of this.spec.tiers) {
      if (t.id === selfTier || t.frontHeight < h + 1.8) continue;
      if (t.span && !inSpan(t.span, phi)) continue;
      const f = this.layout.front(t.id, phi);
      const b = this.layout.back(t.id, phi);
      if (r > f - 0.5 && r < b + 1) ao *= 1 - 0.42 * smooth(-0.5, 7, r - f);
    }
    for (const bx of this.spec.boxes) {
      if (bx.floor < h + 1.8 || !inSpan(bx.span, phi)) continue;
      const f = this.layout.front(bx.ring.tierId, phi) + bx.ring.offset;
      if (r > f - 0.5 && r < f + bx.ring.depth) ao *= 1 - 0.3 * smooth(-0.5, 4, r - f);
    }
    return Math.max(0.35, ao);
  }
}

/** Normal para dentro (apontando para o campo) do contorno do anel em φ. */
function inwardNormal(layout: StadiumLayout, tierId: string, phi: number, out = new THREE.Vector3()) {
  const d = 0.25;
  const a = polarWorld(phi - d, layout.front(tierId, phi - d));
  const b = polarWorld(phi + d, layout.front(tierId, phi + d));
  const tx = b.x - a.x,
    tz = b.z - a.z;
  // perpendicular no plano; escolhe o lado do centro
  out.set(-tz, 0, tx).normalize();
  const p = polarWorld(phi, layout.front(tierId, phi));
  if (out.x * -p.x + out.z * -p.z < 0) out.negate();
  return out;
}

type Segment = { kind: 'seats' | 'stair' | 'divider'; from: number; len: number; dir: 'cw' | 'ccw'; block?: Block };

/** Divide a faixa do anel em trechos de cadeiras (um por bloco) e de escada (entre blocos). */
function segmentsOf(spec: StadiumSpec, layout: StadiumLayout, tier: Tier): Segment[] {
  const span = tier.span ?? { from: spec.blocks.find((b) => b.tierId === tier.id)?.span.from ?? 0, to: 0, dir: 'ccw' as const };
  const full = !tier.span;
  const total = full ? 360 : spanLength(span);
  const along = (phi: number) => (span.dir === 'ccw' ? mod360(span.from - phi) : mod360(phi - span.from));
  const blocks = spec.blocks.filter((b) => b.tierId === tier.id).sort((a, b) => along(a.span.from) - along(b.span.from));
  const midR = (phi: number) => layout.front(tier.id, phi) + layout.depth(tier) / 2;
  const halfDeg = (w: number, phi: number) => (w / 2 / midR(phi)) / RAD;
  const segs: Segment[] = [];
  blocks.forEach((b, i) => {
    const s = along(b.span.from);
    let e = along(b.span.to);
    if (e <= s) e += 360;
    const prev = i > 0 ? blocks[i - 1]! : full ? blocks[blocks.length - 1]! : undefined;
    const hb = prev ? halfDeg(prev.stairsAfter, b.span.from) : 0;
    const ha = i < blocks.length - 1 || full ? halfDeg(b.stairsAfter, b.span.to) : 0;
    segs.push({ kind: 'seats', from: s + hb, len: Math.max(0.05, e - ha - (s + hb)), dir: span.dir, block: b });
    // entre setores diferentes: divisória branca fina; entre blocos do mesmo setor: escada
    const next = i < blocks.length - 1 ? blocks[i + 1]! : full ? blocks[0]! : undefined;
    const kind = next && next.sectorId !== b.sectorId ? 'divider' : 'stair';
    if (ha > 0) segs.push({ kind, from: e - ha, len: 2 * ha, dir: span.dir });
  });
  if (!blocks.length) segs.push({ kind: 'stair', from: 0, len: total, dir: span.dir });
  // converte "distância ao longo da faixa" de volta para φ
  return segs.map((s) => ({ ...s, from: span.dir === 'ccw' ? mod360(span.from - s.from) : mod360(span.from + s.from) }));
}
const segAt = (s: Segment, t: number) => mod360(s.dir === 'ccw' ? s.from - s.len * t : s.from + s.len * t);

export interface BowlBuild {
  group: THREE.Group;
  /** Malha de cada anel, para o toque (fase 3) e o destaque de setor. */
  tiers: Map<string, THREE.Mesh>;
}

export function buildBowl(spec: StadiumSpec, layout: StadiumLayout, q: Quality): BowlBuild {
  const group = new THREE.Group();
  group.name = 'bowl';
  const tiers = new Map<string, THREE.Mesh>();
  const ao = new AmbientOcclusion(spec, layout);
  const concrete = new MeshBuilder({ color: 3 });
  // concreto (tom quente) e branco do acabamento, com a oclusão multiplicada
  const grey = (v: number) => ({ color: [0.76 * v, 0.745 * v, 0.705 * v] });
  const whiteC = new THREE.Color(spec.rim.color);
  const whiteT = (v: number) => ({ color: [whiteC.r * v, whiteC.g * v, whiteC.b * v] });
  const sectorIndex = new Map(spec.sectors.map((x, i) => [x.id, i]));
  const blockIndex = new Map(spec.blocks.map((x, i) => [x.id, i]));
  const premium = new Set(spec.sectors.filter((x) => x.kind === 'premium').map((x) => x.id));
  const tmp = new THREE.Vector3();
  const sw = spec.seat.width;

  for (const tier of spec.tiers) {
    const mix = spec.seat.mix[tier.id] ?? Object.values(spec.seat.mix)[0]!;
    const mat = bowlMaterial({ colors: spec.seat.palette.map((p) => p.color), front: mix.front, back: mix.back, white: spec.rim.color });
    const mb = new MeshBuilder({ aSeat: 4, aVom: 3, aAO: 1, aSeed: 1, aSector: 3, aEdge: 4 });
    const up = new THREE.Vector3(0, 1, 0);
    const R = tier.rows;
    const rowH = (r: number) => layout.rowHeight(tier, r);
    const rowR = (r: number, phi: number) => layout.front(tier.id, phi) + layout.rowOffset(tier, r);

    const segs = segmentsOf(spec, layout, tier);
    // tipo de borda de cada trecho de cadeiras: 1 = escada (bloco), 2 = divisória ou fim do anel (setor)
    const edgeType = (k: number) => {
      const o = segs[k];
      return !o ? 2 : o.kind === 'stair' ? 1 : o.kind === 'divider' ? 2 : 0;
    };
    for (const [si, seg] of segs.entries()) {
      const startType = edgeType(tier.span ? si - 1 : (si - 1 + segs.length) % segs.length);
      const endType = edgeType(tier.span ? si + 1 : (si + 1) % segs.length);
      const n = seg.kind !== 'seats' ? 2 : Math.max(2, Math.ceil(seg.len / q.angularStep));
      const sec = seg.block
        ? [sectorIndex.get(seg.block.sectorId) ?? -1, premium.has(seg.block.sectorId) ? 1 : 0, blockIndex.get(seg.block.id) ?? -1]
        : [-1, 0, -1];
      const phis = Array.from({ length: n + 1 }, (_, i) => segAt(seg, i / n));
      const seed = seg.block ? hashString(seg.block.id) : 0;
      // comprimento de arco acumulado por fileira (centro do assento), para numerar as cadeiras
      const arcs: number[][] = [];
      for (let r = 0; r < R; r++) {
        const acc = [0];
        for (let i = 1; i <= n; i++) {
          const a = polarWorld(phis[i - 1]!, layout.seatRadius(tier, r, phis[i - 1]!));
          const b = polarWorld(phis[i]!, layout.seatRadius(tier, r, phis[i]!));
          acc.push(acc[i - 1]! + a.distanceTo(b));
        }
        arcs.push(acc);
      }
      const vom = seg.block?.vomitories[0];
      const vomRow = vom ? vom.row : -1;
      for (let i = 0; i < n; i++) {
        const p0 = phis[i]!,
          p1 = phis[i + 1]!;
        const n0 = inwardNormal(layout, tier.id, p0).clone(),
          n1 = inwardNormal(layout, tier.id, p1).clone();
        for (let r = 0; r < R; r++) {
          const L = arcs[r]![n]!;
          const nSeats = Math.floor(L / sw);
          const pad = (L - nSeats * sw) / 2;
          const su0 = (arcs[r]![i]! - pad) / sw,
            su1 = (arcs[r]![i + 1]! - pad) / sw;
          const vomU = vom ? (L * vom.at - pad) / sw : -1;
          const vomHalf = vom ? vom.width / 2 / sw + 0.5 : 0;
          const kind = seg.kind === 'seats' ? 1 : seg.kind === 'divider' ? 2 : 0;
          const tt = R > 1 ? r / (R - 1) : 0;
          const ra0 = rowR(r, p0),
            rb0 = rowR(r, p0) + tier.rowDepth,
            ra1 = rowR(r, p1),
            rb1 = rowR(r, p1) + tier.rowDepth;
          const h = rowH(r),
            h2 = rowH(r + 1);
          const aoF0 = ao.at(p0, ra0 + 0.4, h, tier.id),
            aoF1 = ao.at(p1, ra1 + 0.4, h, tier.id);
          const common = (su: number, rc: number, a: number) => ({
            aSeat: [su, rc, kind, tt],
            aVom: [vomU, vomRow, vomHalf],
            aAO: [a],
            aSeed: [seed],
            aSector: sec,
            aEdge: [nSeats, startType, endType, R],
          });
          // piso do degrau (rc de r a r+0,5)
          mb.quad(
            [polarWorld(p0, ra0, h), polarWorld(p0, rb0, h), polarWorld(p1, rb1, h), polarWorld(p1, ra1, h)],
            up,
            [common(su0, r, aoF0), common(su0, r + 0.4999, aoF0), common(su1, r + 0.4999, aoF1), common(su1, r, aoF1)]
          );
          // espelho (rc de r+0,5 a r+1), de baixo para cima, voltado para o campo
          if (r < R - 1)
            mb.quad(
              [polarWorld(p0, rb0, h), polarWorld(p0, rb0, h2), polarWorld(p1, rb1, h2), polarWorld(p1, rb1, h)],
              [n0, n0, n1, n1],
              [common(su0, r + 0.5, aoF0), common(su0, r + 0.9999, aoF0), common(su1, r + 0.9999, aoF1), common(su1, r + 0.5, aoF1)]
            );
        }
      }
    }
    const geo = mb.build();
    geo.computeBoundingSphere();
    mat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `tier:${tier.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { tierId: tier.id };
    group.add(mesh);
    tiers.set(tier.id, mesh);

    // ── concreto: mureta da frente, laje de baixo, parede do fundo e cabeceiras
    const span = tier.span;
    const len = span ? spanLength(span) : 360;
    const n = Math.max(8, Math.ceil(len / q.angularStep));
    const phiAt = (t: number) => (span ? spanAt(span, t) : mod360(t * 360));
    const top = rowH(R);
    const isGround = tier.frontHeight < 4;
    const wallBottom = isGround ? 0 : tier.frontHeight - 1.6;
    const softBack = top - 1.6;
    for (let i = 0; i < n; i++) {
      const p0 = phiAt(i / n),
        p1 = phiAt((i + 1) / n);
      const f0 = layout.front(tier.id, p0),
        f1 = layout.front(tier.id, p1);
      const b0 = layout.back(tier.id, p0),
        b1 = layout.back(tier.id, p1);
      const nIn0 = inwardNormal(layout, tier.id, p0).clone(),
        nIn1 = inwardNormal(layout, tier.id, p1).clone();
      const nOut0 = nIn0.clone().negate(),
        nOut1 = nIn1.clone().negate();
      const wallTop = tier.frontHeight + tier.frontWall;
      const a0 = ao.at(p0, f0, tier.frontHeight),
        a1 = ao.at(p1, f1, tier.frontHeight);
      // mureta: face para o campo
      concrete.quad(
        [polarWorld(p0, f0, wallBottom), polarWorld(p1, f1, wallBottom), polarWorld(p1, f1, wallTop), polarWorld(p0, f0, wallTop)],
        [nIn0, nIn1, nIn1, nIn0],
        isGround ? [grey(a0 * 0.92), grey(a1 * 0.92), grey(a1), grey(a0)] : [whiteT(a0 * 0.9), whiteT(a1 * 0.9), whiteT(a1), whiteT(a0)]
      );
      // topo da mureta (branco: desenha o contorno de cada anel visto de cima) e face de trás
      const fw = 0.25;
      concrete.quad(
        [polarWorld(p0, f0, wallTop), polarWorld(p1, f1, wallTop), polarWorld(p1, f1 + fw, wallTop), polarWorld(p0, f0 + fw, wallTop)],
        new THREE.Vector3(0, 1, 0),
        [whiteT(a0), whiteT(a1), whiteT(a1), whiteT(a0)]
      );
      concrete.quad(
        [polarWorld(p0, f0 + fw, wallTop), polarWorld(p1, f1 + fw, wallTop), polarWorld(p1, f1 + fw, tier.frontHeight), polarWorld(p0, f0 + fw, tier.frontHeight)],
        [nOut0, nOut1, nOut1, nOut0],
        [grey(a0 * 0.85), grey(a1 * 0.85), grey(a1 * 0.7), grey(a0 * 0.7)]
      );
      // laje de baixo dos anéis suspensos
      if (!isGround) {
        const down = new THREE.Vector3(0, -1, 0);
        concrete.quad(
          [polarWorld(p0, f0, wallBottom), polarWorld(p0, b0, softBack), polarWorld(p1, b1, softBack), polarWorld(p1, f1, wallBottom)],
          [down, down, down, down],
          [grey(0.55), grey(0.45), grey(0.45), grey(0.55)]
        );
      }
      // parede do fundo, acima da última fileira (nunca atravessa a cobertura)
      let bt = Math.min(top + tier.backWall, roofUnderside(spec, (p0 + p1) / 2, (b0 + b1) / 2) - 0.6);
      // com camarote logo atrás, a parede não passa do piso dele (senão tapa a vista do camarote)
      for (const bx of spec.boxes)
        if (bx.ring.tierId === tier.id && inSpan(bx.span, (p0 + p1) / 2)) bt = Math.min(bt, Math.max(top + 0.3, bx.floor - 0.4));
      const ab0 = ao.at(p0, b0 - 0.3, top),
        ab1 = ao.at(p1, b1 - 0.3, top);
      concrete.quad(
        [polarWorld(p0, b0, top), polarWorld(p1, b1, top), polarWorld(p1, b1, bt), polarWorld(p0, b0, bt)],
        [nIn0, nIn1, nIn1, nIn0],
        [grey(ab0 * 0.7), grey(ab1 * 0.7), grey(ab1 * 0.85), grey(ab0 * 0.85)]
      );
      concrete.quad(
        [polarWorld(p0, b0, bt), polarWorld(p1, b1, bt), polarWorld(p1, b1 + 0.4, bt), polarWorld(p0, b0 + 0.4, bt)],
        new THREE.Vector3(0, 1, 0),
        grey(0.9)
      );
    }
    // cabeceiras dos anéis com faixa: perfil escalonado fechado até a laje
    if (span) {
      for (const [t, sign] of [
        [0, 1],
        [1, -1],
      ] as const) {
        const phi = phiAt(t);
        const tan = polarWorld(phi + 0.01 * sign * (span.dir === 'ccw' ? -1 : 1), 1).sub(polarWorld(phi, 1)).normalize().negate();
        for (let r = 0; r < R; r++) {
          const ra = rowR(r, phi),
            rb = ra + tier.rowDepth;
          const h = rowH(r + 1);
          const base = isGround ? 0 : wallBottom + ((softBack - wallBottom) * (ra - layout.front(tier.id, phi))) / layout.depth(tier);
          const baseB = isGround ? 0 : wallBottom + ((softBack - wallBottom) * (rb - layout.front(tier.id, phi))) / layout.depth(tier);
          concrete.quad(
            [polarWorld(phi, ra, base), polarWorld(phi, rb, baseB), polarWorld(phi, rb, h), polarWorld(phi, ra, h)],
            tan,
            grey(0.78)
          );
        }
      }
    }
    void tmp;
  }

  const cg = concrete.build();
  const cm = new THREE.Mesh(cg, Object.assign(concreteMaterial('#DAD7D0'), { side: THREE.DoubleSide }));
  cm.name = 'bowl-concrete';
  cm.castShadow = true;
  cm.receiveShadow = true;
  group.add(cm);
  return { group, tiers };
}
