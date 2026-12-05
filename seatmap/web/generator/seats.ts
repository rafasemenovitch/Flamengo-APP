/**
 * Cadeiras individuais, só no nível bloco: o bloco escolhido e os vizinhos visíveis, cada cadeira
 * uma instância (InstancedMesh), com a cor do estado por instância. Nunca o estádio inteiro.
 *
 * - livre: a cor real da cadeira (paleta da especificação);
 * - ocupada: a cor real apagada; reservada por outra pessoa: cinza claro;
 * - selecionada: a cor de seleção do app;
 * - vaga de cadeirante: plataforma branca no lugar da cadeira.
 * As cadeiras entram fileira a fileira (desligado com "reduzir movimento").
 */
import * as THREE from 'three';

import type { StadiumLayout } from '../../../src/services/seatmap/layout';
import type { Availability } from '../../../src/services/seatmap/occupancy';
import { SEAT_ACCESSIBLE, SEAT_RESERVED } from '../../../src/services/seatmap/colors';
import type { SeatPlace, StadiumSpec } from '../../../src/services/seatmap/types';
import { hashString, toWorld } from '../world';

/** Ocupada: a cor real apagada (menos cor e mais escura), para a livre se destacar sem o bloco escurecer. */
const GREY = new THREE.Color('#7A7A80');
const RESERVED = new THREE.Color(SEAT_RESERVED);
const ACCESSIBLE = new THREE.Color(SEAT_ACCESSIBLE);
const SELECTED = new THREE.Color('#C8102E');

function seatGeometry(w: number) {
  const parts: THREE.BufferGeometry[] = [];
  // assento levemente inclinado para trás
  const pan = new THREE.BoxGeometry(w * 0.9, 0.055, 0.4);
  pan.rotateX(-0.08);
  pan.translate(0, 0.42, -0.02);
  // encosto inclinado
  const back = new THREE.BoxGeometry(w * 0.9, 0.36, 0.05);
  back.rotateX(0.18);
  back.translate(0, 0.64, 0.2);
  // suporte central
  const post = new THREE.BoxGeometry(0.06, 0.4, 0.06);
  post.translate(0, 0.2, 0.08);
  parts.push(pan, back, post);
  const merged = new THREE.BufferGeometry();
  const geos = parts.map((g) => g.toNonIndexed());
  const pos = geos.flatMap((g) => Array.from(g.getAttribute('position').array as Float32Array));
  const nor = geos.flatMap((g) => Array.from(g.getAttribute('normal').array as Float32Array));
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return merged;
}

function plateGeometry(w: number) {
  const g = new THREE.BoxGeometry(w * 0.95, 0.03, 0.62);
  g.translate(0, 0.015, 0);
  return g.toNonIndexed();
}

export interface SeatHit {
  seat: SeatPlace;
  state: number;
  /** Distância na tela (px). */
  dist: number;
}

export class SeatsLayer {
  readonly group = new THREE.Group();
  private seatMesh?: THREE.InstancedMesh;
  private plateMesh?: THREE.InstancedMesh;
  /** Cadeiras mostradas, na ordem das instâncias (cadeiras e plataformas em malhas separadas). */
  seats: SeatPlace[] = [];
  private states: number[] = [];
  private meshOf: ('seat' | 'plate')[] = [];
  private indexOf: number[] = [];
  private world: THREE.Vector3[] = [];
  private base: THREE.Color[] = [];
  private selected = new Set<string>();
  private appear?: { start: number; delays: Float32Array };
  private readonly seatGeo: THREE.BufferGeometry;
  private readonly plateGeo: THREE.BufferGeometry;
  private readonly seatMat: THREE.MeshStandardMaterial;
  private readonly plateMat: THREE.MeshStandardMaterial;
  blockIds: string[] = [];

  constructor(
    private spec: StadiumSpec,
    private layout: StadiumLayout
  ) {
    this.group.name = 'seats';
    this.seatGeo = seatGeometry(spec.seat.width);
    this.plateGeo = plateGeometry(spec.seat.width);
    this.seatMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, emissive: '#000000' });
    this.plateMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 });
  }

  /** Cor real da cadeira: sorteio determinístico na paleta, com os pesos da profundidade do anel. */
  private realColor(s: SeatPlace, tierId: string, rows: number) {
    const mix = this.spec.seat.mix[tierId] ?? Object.values(this.spec.seat.mix)[0]!;
    const t = rows > 1 ? s.rowIndex / (rows - 1) : 0;
    const w = mix.front.map((f, i) => f + ((mix.back[i] ?? f) - f) * t);
    const sum = w.reduce((a, b) => a + b, 0);
    let h = hashString(s.id) * sum;
    let k = 0;
    while (k < w.length - 1 && h > w[k]!) h -= w[k++]!;
    return new THREE.Color(this.spec.seat.palette[k]?.color ?? '#888888');
  }

  /** Monta as cadeiras dos blocos pedidos com o estado de cada uma. */
  show(blockIds: string[], av: Availability, animate: boolean) {
    this.clear();
    this.blockIds = blockIds;
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0);
    const seatList: { s: SeatPlace; st: number; color: THREE.Color; plate: boolean }[] = [];
    for (const id of blockIds) {
      const block = this.spec.blocks.find((b) => b.id === id);
      if (!block) continue;
      const tier = this.layout.tier(block.tierId);
      const st = av.blocks[id];
      this.layout.seats(block).forEach((s, i) => {
        seatList.push({ s, st: st?.[i] ?? 1, color: this.realColor(s, tier.id, tier.rows), plate: s.kind === 'cadeirante' });
      });
    }
    const nSeat = seatList.filter((x) => !x.plate).length,
      nPlate = seatList.length - nSeat;
    this.seatMesh = new THREE.InstancedMesh(this.seatGeo, this.seatMat, Math.max(1, nSeat));
    this.plateMesh = new THREE.InstancedMesh(this.plateGeo, this.plateMat, Math.max(1, nPlate));
    this.seatMesh.count = nSeat;
    this.plateMesh.count = nPlate;
    let si = 0,
      pi = 0;
    const delays = new Float32Array(seatList.length);
    seatList.forEach((x, k) => {
      const p = toWorld(x.s.u, x.s.v, x.s.h);
      // a cadeira olha para onde o torcedor olha (o campo)
      q.setFromAxisAngle(up, (-x.s.facing * Math.PI) / 180);
      m.compose(p, q, new THREE.Vector3(1, 1, 1));
      this.seats.push(x.s);
      this.states.push(x.st);
      this.world.push(p.clone().add(new THREE.Vector3(0, 0.5, 0)));
      this.base.push(x.color);
      if (x.plate) {
        this.plateMesh!.setMatrixAt(pi, m);
        this.meshOf.push('plate');
        this.indexOf.push(pi++);
      } else {
        this.seatMesh!.setMatrixAt(si, m);
        this.meshOf.push('seat');
        this.indexOf.push(si++);
      }
      delays[k] = x.s.rowIndex * 16 + (hashString(x.s.id) * 90) | 0;
    });
    this.seatMesh.castShadow = true;
    this.seatMesh.receiveShadow = true;
    this.plateMesh.receiveShadow = true;
    this.group.add(this.seatMesh, this.plateMesh);
    this.recolor();
    this.appear = animate ? { start: performance.now(), delays } : undefined;
    if (animate) this.update(performance.now());
  }

  private colorFor(k: number) {
    const s = this.seats[k]!;
    if (this.selected.has(s.id)) return SELECTED;
    const st = this.states[k]!;
    if (st === 1) return this.base[k]!.clone().lerp(GREY, 0.78).multiplyScalar(0.72);
    if (st === 2) return RESERVED;
    if (s.kind === 'cadeirante') return ACCESSIBLE;
    return this.base[k]!;
  }

  private recolor() {
    if (!this.seatMesh || !this.plateMesh) return;
    for (let k = 0; k < this.seats.length; k++) {
      const mesh = this.meshOf[k] === 'plate' ? this.plateMesh : this.seatMesh;
      mesh.setColorAt(this.indexOf[k]!, this.colorFor(k));
    }
    if (this.seatMesh.instanceColor) this.seatMesh.instanceColor.needsUpdate = true;
    if (this.plateMesh.instanceColor) this.plateMesh.instanceColor.needsUpdate = true;
  }

  setSelected(ids: string[]) {
    this.selected = new Set(ids);
    this.recolor();
  }

  setAvailability(av: Availability) {
    let k = 0;
    for (const id of this.blockIds) {
      const st = av.blocks[id];
      const block = this.spec.blocks.find((b) => b.id === id);
      if (!block) continue;
      const n = this.layout.seats(block).length;
      for (let i = 0; i < n; i++) this.states[k++] = st?.[i] ?? 1;
    }
    this.recolor();
  }

  /** Animação de entrada: devolve true enquanto ainda está mexendo. */
  update(now: number) {
    if (!this.appear || !this.seatMesh || !this.plateMesh) return false;
    const t = now - this.appear.start;
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0);
    let moving = false;
    for (let k = 0; k < this.seats.length; k++) {
      const local = (t - this.appear.delays[k]!) / 240;
      const e = local <= 0 ? 0 : local >= 1 ? 1 : 1 - (1 - local) ** 3;
      if (e < 1) moving = true;
      const s = this.seats[k]!;
      const p = toWorld(s.u, s.v, s.h);
      q.setFromAxisAngle(up, (-s.facing * Math.PI) / 180);
      m.compose(p, q, new THREE.Vector3(1, Math.max(0.001, e), 1));
      (this.meshOf[k] === 'plate' ? this.plateMesh : this.seatMesh).setMatrixAt(this.indexOf[k]!, m);
    }
    this.seatMesh.instanceMatrix.needsUpdate = true;
    this.plateMesh.instanceMatrix.needsUpdate = true;
    if (!moving) this.appear = undefined;
    return true;
  }

  /**
   * A cadeira mais perto do ponto tocado na tela e a livre mais perto dentro de `radius` px.
   * Área de toque expandida: com o dedo, acerta-se a cadeira livre mais próxima.
   */
  nearest(camera: THREE.Camera, width: number, height: number, x: number, y: number, radius: number) {
    let any: SeatHit | null = null,
      free: SeatHit | null = null;
    const v = new THREE.Vector3();
    for (let k = 0; k < this.seats.length; k++) {
      v.copy(this.world[k]!).project(camera);
      if (v.z > 1) continue;
      const sx = ((v.x + 1) / 2) * width,
        sy = ((1 - v.y) / 2) * height;
      const d = Math.hypot(sx - x, sy - y);
      if (!any || d < any.dist) any = { seat: this.seats[k]!, state: this.states[k]!, dist: d };
      if (this.states[k] === 0 && d <= radius && (!free || d < free.dist)) free = { seat: this.seats[k]!, state: 0, dist: d };
    }
    return { any, free };
  }

  /** Posição (cena) de uma cadeira mostrada. */
  worldOf(seatId: string) {
    const k = this.seats.findIndex((s) => s.id === seatId);
    return k < 0 ? null : this.world[k]!.clone();
  }

  clear() {
    for (const m of [this.seatMesh, this.plateMesh]) if (m) {
      this.group.remove(m);
      m.dispose();
    }
    this.seatMesh = this.plateMesh = undefined;
    this.seats = [];
    this.states = [];
    this.meshOf = [];
    this.indexOf = [];
    this.world = [];
    this.base = [];
    this.blockIds = [];
    this.appear = undefined;
  }

  dispose() {
    this.clear();
    this.seatGeo.dispose();
    this.plateGeo.dispose();
    this.seatMat.dispose();
    this.plateMat.dispose();
  }
}
