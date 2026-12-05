/**
 * Entorno a partir do surroundings.json (OSM): chão, áreas (grama, parque, mata, água,
 * estacionamento, calçada), ruas com faixa central, caminhos, trilhos, prédios em volume,
 * árvores instanciadas (as do OSM mais as espalhadas nas áreas verdes) e postes acesos à noite.
 */
import * as THREE from 'three';

import { buildingMaterial, groundMaterial } from './materials';
import type { Quality } from '../../quality';
import { MeshBuilder, hash1, toWorld } from '../../world';

type P = [number, number];
export interface Surroundings {
  radius: number;
  roads: { kind: string; width: number; pts: P[]; bridge?: boolean }[];
  paths: { width: number; pts: P[] }[];
  areas: { kind: string; pts: P[] }[];
  buildings: { h: number; kind: string; pts: P[] }[];
  rails: P[][];
  trees: P[];
  /** Picos com altitude (u, v, m), para o relevo distante. */
  peaks?: [number, number, number][];
}

export interface SurroundingsBuild {
  group: THREE.Group;
  buildingMat: ReturnType<typeof buildingMaterial>;
  streetLights: THREE.InstancedMesh;
}

const AREA_STYLE: Record<string, { color: string; y: number }> = {
  grama: { color: '#7E9F58', y: 0.15 },
  canteiro: { color: '#78A055', y: 0.175 },
  parque: { color: '#6F9A50', y: 0.15 },
  quadra: { color: '#5F9150', y: 0.225 },
  mata: { color: '#4F7A3E', y: 0.2 },
  agua: { color: '#4A7A93', y: 0.25 },
  estacionamento: { color: '#A3A099', y: 0.25 },
  calcada: { color: '#CFC9BE', y: 0.275 },
  plataforma: { color: '#BBB6AC', y: 0.3 },
};

function pointInPoly(u: number, v: number, poly: P[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i]!,
      [uj, vj] = poly[j]!;
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
  }
  return inside;
}
const polyArea = (poly: P[]) => Math.abs(poly.reduce((s, [u, v], i) => {
  const [u2, v2] = poly[(i + 1) % poly.length]!;
  return s + u * v2 - u2 * v;
}, 0)) / 2;

export function buildSurroundings(data: Surroundings, q: Quality, stadiumRadius: (phi: number) => number): SurroundingsBuild {
  const group = new THREE.Group();
  group.name = 'surroundings';
  const up = new THREE.Vector3(0, 1, 0);
  const color = (hex: string, k = 1) => {
    const c = new THREE.Color(hex);
    return [c.r * k, c.g * k, c.b * k];
  };
  const insideStadium = (u: number, v: number) => Math.hypot(u, v) < stadiumRadius((Math.atan2(v, u) * 180) / Math.PI) + 30;

  // chão base (cidade): tom neutro, some na névoa
  const ground = new THREE.Mesh(new THREE.CircleGeometry(data.peaks?.length ? data.radius + 60 : 5000, 64), new THREE.MeshStandardMaterial({ color: '#B3AC9E', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  // relevo distante: soma suave de montes centrados nos picos reais (OSM), mata nas encostas
  if (data.peaks?.length) group.add(buildRelief(data.peaks, data.radius));

  // áreas (triangulação 2D)
  const areas = new MeshBuilder({ color: 3 });
  for (const a of data.areas) {
    const st = AREA_STYLE[a.kind];
    if (!st || a.pts.length < 4) continue;
    const pts = a.pts.slice(0, -1).map(([u, v]) => new THREE.Vector2(u, v));
    if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    const k = 0.94 + hash1(a.pts.length, a.pts[0]![0]) * 0.1;
    const c = color(st.color, k);
    for (const [i, j, l] of tris) {
      for (const idx of [i!, l!, j!]) areas.vertex(toWorld(pts[idx]!.x, pts[idx]!.y, st.y), up, { color: c });
    }
  }
  const areaMesh = new THREE.Mesh(areas.build(), groundMaterial());
  areaMesh.receiveShadow = true;
  areaMesh.name = 'areas';
  group.add(areaMesh);

  // ruas, caminhos e trilhos: faixas ao longo das polilinhas
  const roads = new MeshBuilder({ color: 3 });
  const ribbon = (pts: P[], width: number, y: number, c: number[]) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [u0, v0] = pts[i]!,
        [u1, v1] = pts[i + 1]!;
      const len = Math.hypot(u1 - u0, v1 - v0);
      if (len < 0.05) continue;
      const nu = (-(v1 - v0) / len) * (width / 2),
        nv = ((u1 - u0) / len) * (width / 2);
      // cobre as juntas com um pouco de sobra
      const eu = ((u1 - u0) / len) * (width * 0.25),
        ev = ((v1 - v0) / len) * (width * 0.25);
      roads.quad(
        [
          toWorld(u0 - eu + nu, v0 - ev + nv, y),
          toWorld(u0 - eu - nu, v0 - ev - nv, y),
          toWorld(u1 + eu - nu, v1 + ev - nv, y),
          toWorld(u1 + eu + nu, v1 + ev + nv, y),
        ],
        up,
        { color: c }
      );
    }
  };
  for (const r of data.paths) ribbon(r.pts, r.width, 0.36, color('#D9D3C7'));
  for (const r of data.rails) {
    ribbon(r, 3.4, 0.34, color('#7A746B'));
    ribbon(r, 1.6, 0.4, color('#3E3B37'));
  }
  const lampPositions: THREE.Vector3[] = [];
  for (const r of data.roads) {
    const y = r.bridge ? 0.55 : 0.48;
    ribbon(r.pts, r.width + 1.6, y - 0.06, color('#BDB7AC')); // meio-fio/calçada
    ribbon(r.pts, r.width, y, color('#6A6C70', 0.95 + hash1(r.pts.length) * 0.1));
    // faixa central tracejada nas vias maiores
    if (['primary', 'secondary', 'tertiary', 'trunk'].includes(r.kind)) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [u0, v0] = r.pts[i]!,
          [u1, v1] = r.pts[i + 1]!;
        const len = Math.hypot(u1 - u0, v1 - v0);
        for (let s = 0; s < len - 3; s += 9) {
          const a = s / len,
            b = (s + 3) / len;
          ribbon([[u0 + (u1 - u0) * a, v0 + (v1 - v0) * a], [u0 + (u1 - u0) * b, v0 + (v1 - v0) * b]], 0.15, y + 0.05, color('#EDEBE4'));
        }
      }
    }
    // postes a cada ~32 m, de um lado
    let acc = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [u0, v0] = r.pts[i]!,
        [u1, v1] = r.pts[i + 1]!;
      const len = Math.hypot(u1 - u0, v1 - v0);
      while (acc < len) {
        const t = acc / len;
        const nu = (-(v1 - v0) / len) * (r.width / 2 + 0.8),
          nv = ((u1 - u0) / len) * (r.width / 2 + 0.8);
        lampPositions.push(toWorld(u0 + (u1 - u0) * t + nu, v0 + (v1 - v0) * t + nv, 8));
        acc += 32;
      }
      acc -= len;
    }
  }
  const roadMesh = new THREE.Mesh(roads.build(), groundMaterial());
  roadMesh.receiveShadow = true;
  roadMesh.name = 'roads';
  group.add(roadMesh);

  // prédios: paredes e teto, cor clara com variação
  const bm = new MeshBuilder({ color: 3 });
  for (const b of data.buildings) {
    const ring = b.pts.slice(0, -1);
    if (ring.length < 3) continue;
    const cu = ring.reduce((s, p) => s + p[0], 0) / ring.length,
      cv = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (insideStadium(cu, cv)) continue;
    const h = b.h;
    const tone = 0.86 + hash1(cu, cv) * 0.12;
    const warm = hash1(cv, cu) > 0.5;
    const wall = color(warm ? '#E3DDD2' : '#D6D7D6', tone);
    const roofC = color(b.kind === 'roof' ? '#9A958D' : '#B7B2A8', tone);
    const pts2 = ring.map(([u, v]) => new THREE.Vector2(u, v));
    const cw = THREE.ShapeUtils.isClockWise(pts2);
    for (let i = 0; i < ring.length; i++) {
      const [u0, v0] = ring[i]!,
        [u1, v1] = ring[(i + 1) % ring.length]!;
      const len = Math.hypot(u1 - u0, v1 - v0);
      if (len < 0.01) continue;
      // normal para fora
      let nu = (v1 - v0) / len,
        nv = -(u1 - u0) / len;
      if (cw) {
        nu = -nu;
        nv = -nv;
      }
      const n = toWorld(nu, nv, 0).normalize();
      const base = b.kind === 'roof' ? h - 1 : 0;
      bm.quad([toWorld(u0, v0, base), toWorld(u1, v1, base), toWorld(u1, v1, h), toWorld(u0, v0, h)], n, [
        { color: wall.map((x) => x * 0.78) },
        { color: wall.map((x) => x * 0.78) },
        { color: wall },
        { color: wall },
      ]);
    }
    const ordered = cw ? [...pts2].reverse() : pts2;
    for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(ordered, []))
      for (const idx of [i!, l!, j!]) bm.vertex(toWorld(ordered[idx]!.x, ordered[idx]!.y, h), up, { color: roofC });
  }
  const buildingMat = buildingMaterial();
  buildingMat.side = THREE.DoubleSide;
  const bMesh = new THREE.Mesh(bm.build(), buildingMat);
  bMesh.castShadow = true;
  bMesh.receiveShadow = true;
  bMesh.name = 'buildings';
  group.add(bMesh);

  // árvores: as do OSM mais as espalhadas nas áreas verdes (densidade por tipo)
  const treePts: P[] = data.trees.filter(([u, v]) => !insideStadium(u, v));
  const density: Record<string, number> = { mata: 1 / 45, parque: 1 / 140, grama: 1 / 700, canteiro: 1 / 300 };
  let seed = 1;
  for (const a of data.areas) {
    const d = density[a.kind];
    if (!d) continue;
    const want = Math.min(900, Math.floor(polyArea(a.pts) * d * q.treeDensity));
    const us = a.pts.map((p) => p[0]),
      vs = a.pts.map((p) => p[1]);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    let placed = 0;
    for (let tries = 0; tries < want * 4 && placed < want; tries++) {
      const u = u0 + hash1(seed, 1) * (u1 - u0),
        v = v0 + hash1(seed, 2) * (v1 - v0);
      seed++;
      if (pointInPoly(u, v, a.pts) && !insideStadium(u, v)) {
        treePts.push([u, v]);
        placed++;
      }
    }
  }
  const crownGeo = new THREE.IcosahedronGeometry(1, 0);
  crownGeo.scale(1, 0.82, 1);
  crownGeo.translate(0, 1, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1, 3, 1, true);
  trunkGeo.translate(0, 0.5, 0);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), treePts.length);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#5A4A3A', roughness: 1 }), treePts.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  treePts.forEach(([u, v], i) => {
    const s = 2.4 + hash1(u, v, 1) * 3.2;
    const h = s * (0.9 + hash1(u, v, 2) * 0.5);
    const p = toWorld(u, v, 0);
    m.compose(new THREE.Vector3(p.x, h * 0.55, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash1(v, u) * 6.28), new THREE.Vector3(s, s, s));
    crowns.setMatrixAt(i, m);
    m.compose(p, new THREE.Quaternion(), new THREE.Vector3(1, h * 0.6, 1));
    trunks.setMatrixAt(i, m);
    col.setHSL(0.24 + hash1(u, 3) * 0.06, 0.38 + hash1(v, 4) * 0.12, 0.22 + hash1(u, v, 5) * 0.08);
    crowns.setColorAt(i, col);
  });
  crowns.castShadow = true;
  crowns.receiveShadow = true;
  trunks.castShadow = true;
  crowns.name = 'trees';
  group.add(crowns, trunks);

  // postes (luz de rua): só aparecem à noite
  const lampGeo = new THREE.OctahedronGeometry(0.6, 0);
  const streetLights = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 2) }), lampPositions.length);
  lampPositions.forEach((p, i) => {
    m.makeTranslation(p.x, p.y, p.z);
    streetLights.setMatrixAt(i, m);
  });
  streetLights.visible = false;
  streetLights.name = 'street-lights';
  group.add(streetLights);

  return { group, buildingMat, streetLights };
}

/** Malha polar do relevo: do fim do entorno detalhado até 14 km, altura pelos picos. */
function buildRelief(peaks: [number, number, number][], inner: number) {
  const NR = 46,
    NA = 220,
    R0 = inner + 20,
    R1 = 14000;
  const radius = (i: number) => R0 * (R1 / R0) ** (i / (NR - 1));
  const height = (u: number, v: number) => {
    let h = 0;
    for (const [pu, pv, e] of peaks) {
      const sigma = 280 + e * 0.95;
      const d2 = (u - pu) ** 2 + (v - pv) ** 2;
      if (d2 > 9 * sigma * sigma) continue;
      h = Math.max(h, e * Math.exp(-d2 / (sigma * sigma)));
    }
    return h;
  };
  const pos: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  const city = new THREE.Color('#A4A49B'),
    forest = new THREE.Color('#40633A'),
    high = new THREE.Color('#56704A'),
    c = new THREE.Color();
  const w = new THREE.Vector3();
  for (let i = 0; i < NR; i++)
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * Math.PI * 2;
      const r = radius(i);
      const u = r * Math.cos(a),
        v = r * Math.sin(a);
      const h = height(u, v);
      toWorld(u, v, h - 0.5, w);
      pos.push(w.x, w.y, w.z);
      // tecido urbano visto de longe: quarteirões em tons variados e manchas de verde
      const n = hash1(Math.floor(u / 70), Math.floor(v / 70));
      const urban = c.copy(city).multiplyScalar(0.86 + n * 0.22);
      if (hash1(Math.floor(u / 220), Math.floor(v / 220), 7) > 0.78) urban.lerp(forest, 0.55);
      urban.lerp(forest, THREE.MathUtils.smoothstep(h, 35, 110)).lerp(high, THREE.MathUtils.smoothstep(h, 500, 900) * 0.5);
      col.push(c.r, c.g, c.b);
    }
  for (let i = 0; i < NR - 1; i++)
    for (let j = 0; j < NA; j++) {
      const a = i * NA + j,
        b = i * NA + ((j + 1) % NA),
        cc = (i + 1) * NA + j,
        d = (i + 1) * NA + ((j + 1) % NA);
      idx.push(a, cc, b, b, cc, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, flatShading: false }));
  m.name = 'relief';
  // fora da oclusão de tela (GTAO): a vários km a profundidade não tem precisão para ela
  m.layers.set(1);
  m.receiveShadow = false;
  return m;
}
