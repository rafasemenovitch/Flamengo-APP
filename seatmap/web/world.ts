/**
 * Referencial da cena: o gramado no centro, metros. A especificação usa (u, v, altura) com
 * u no eixo maior (+ lado "norte") e v no menor (+ lado "leste"). No three.js: x = v, y = altura,
 * z = −u. Visto de cima: norte para cima, leste para a direita.
 */
import * as THREE from 'three';

export const RAD = Math.PI / 180;

export function toWorld(u: number, v: number, h = 0, target = new THREE.Vector3()) {
  return target.set(v, h, -u);
}
/** Ponto no ângulo φ (graus) a uma distância r do centro. */
export function polarWorld(phi: number, r: number, h = 0, target = new THREE.Vector3()) {
  return target.set(r * Math.sin(phi * RAD), h, -r * Math.cos(phi * RAD));
}
export const mod360 = (x: number) => ((x % 360) + 360) % 360;

/** Hash determinístico 0..1 (mesma semente, mesmo resultado em qualquer aparelho). */
export function hash1(...n: number[]) {
  let h = 2166136261;
  for (const x of n) {
    h ^= Math.floor(x * 1000) | 0;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function hashString(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return ((h >>> 0) % 10000) / 10000;
}

/** Junta geometrias não indexadas com os mesmos atributos (evita depender de addons para isso). */
export function mergeGeometries(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geoms = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  const names = Object.keys(geoms[0]!.attributes);
  for (const name of names) {
    const first = geoms[0]!.getAttribute(name) as THREE.BufferAttribute;
    const total = geoms.reduce((s, g) => s + g.getAttribute(name).count, 0);
    const arr = new Float32Array(total * first.itemSize);
    let off = 0;
    for (const g of geoms) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      arr.set(a.array as Float32Array, off);
      off += a.array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, first.itemSize));
  }
  return out;
}

/**
 * Construtor de malhas com atributos livres: acumula triângulos e devolve uma BufferGeometry.
 * Cada vértice recebe posição, normal e os atributos extras declarados.
 */
const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3();

export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  extra: Record<string, { size: number; data: number[] }> = {};
  constructor(extras: Record<string, number> = {}) {
    for (const [k, size] of Object.entries(extras)) this.extra[k] = { size, data: [] };
  }
  vertex(p: THREE.Vector3, n: THREE.Vector3, attrs: Record<string, number[]> = {}) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    for (const [k, e] of Object.entries(this.extra)) {
      const v = attrs[k] ?? new Array(e.size).fill(0);
      for (let i = 0; i < e.size; i++) e.data.push(v[i] ?? 0);
    }
  }
  /** Quadrilátero a-b-c-d (anti-horário visto pelo lado da normal), cada um com seus atributos. */
  quad(
    p: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3],
    n: THREE.Vector3 | [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3],
    attrs: [Record<string, number[]>, Record<string, number[]>, Record<string, number[]>, Record<string, number[]>] | Record<string, number[]> = {}
  ) {
    const ns = Array.isArray(n) ? n : [n, n, n, n];
    const as = Array.isArray(attrs) ? attrs : [attrs, attrs, attrs, attrs];
    // orienta a face pela normal pedida (a frente do triângulo fica do lado da normal)
    const e1 = _a.subVectors(p[1], p[0]),
      e2 = _b.subVectors(p[2], p[0]);
    const face = _c.crossVectors(e1, e2);
    if (face.lengthSq() < 1e-12) {
      _b.subVectors(p[3], p[0]);
      face.crossVectors(e1, _b);
    }
    const order = face.dot(ns[0]!) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) this.vertex(p[i]!, ns[i]!, as[i]!);
  }
  get count() {
    return this.pos.length / 3;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    for (const [k, e] of Object.entries(this.extra)) g.setAttribute(k, new THREE.Float32BufferAttribute(e.data, e.size));
    return g;
  }
}
