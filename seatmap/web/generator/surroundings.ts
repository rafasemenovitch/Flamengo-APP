/**
 * Vizinhança do estádio na cena de compra: chão das praças e calçadas, ruas, caminhos, trilhos,
 * os prédios mais próximos e as árvores, tudo dos dados reais (OpenStreetMap) recortados a poucos
 * metros. Não é mapa: só ambienta, e tudo se dissolve no fundo do tema do app a partir de uma
 * distância (sem borda e sem horizonte).
 *
 * Leve: cinco malhas (áreas, ruas, prédios, copas e troncos), sem sombra própria além das árvores
 * e prédios perto do estádio. Fora da escolha de lugar: nada aqui é tocável.
 */
import * as THREE from 'three';

import type { Surroundings } from '../../../src/services/seatmap/types';
import type { Quality } from '../quality';
import { MeshBuilder, hash1, toWorld } from '../world';

type P = [number, number];

export interface SurroundingsBuild {
  group: THREE.Group;
}

/** Cores do chão por tipo de área (tons claros e um pouco quentes, como o resto da cena). */
const AREA_STYLE: Record<string, { color: string; y: number }> = {
  grama: { color: '#8BA663', y: 0.15 },
  canteiro: { color: '#86A45F', y: 0.175 },
  parque: { color: '#7FA05A', y: 0.15 },
  quadra: { color: '#6F9A5A', y: 0.225 },
  mata: { color: '#5E8546', y: 0.2 },
  agua: { color: '#6C8FA3', y: 0.25 },
  estacionamento: { color: '#B2AEA6', y: 0.25 },
  calcada: { color: '#D6D1C7', y: 0.275 },
  plataforma: { color: '#C4BFB5', y: 0.3 },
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
const polyArea = (poly: P[]) =>
  Math.abs(
    poly.reduce((s, [u, v], i) => {
      const [u2, v2] = poly[(i + 1) % poly.length]!;
      return s + u * v2 - u2 * v;
    }, 0)
  ) / 2;

/**
 * Esmaecimento suave pela distância ao centro: some no fundo do tema (o canvas é transparente),
 * como a esplanada. `from` e `to` em metros. Volumes (prédios, árvores) continuam escrevendo
 * profundidade; o chão não.
 */
function fadeOut<M extends THREE.Material>(m: M, from: number, to: number, key: string, solid = false) {
  m.transparent = true;
  m.depthWrite = solid;
  const uniforms = { uFadeFrom: { value: from }, uFadeTo: { value: to } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFadePos;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
{
  vec4 fp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  fp = instanceMatrix * fp;
  #endif
  vFadePos = (modelMatrix * fp).xyz;
}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFadePos; uniform float uFadeFrom; uniform float uFadeTo;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(uFadeFrom, uFadeTo, length(vFadePos.xz));');
  };
  m.customProgramCacheKey = () => `seatmap-fade-${key}`;
  return m;
}

export function buildSurroundings(
  data: Surroundings,
  q: Quality,
  /** Raio da base da fachada em cada ângulo φ (graus): nada da vizinhança entra no estádio. */
  stadiumBase: (phi: number) => number,
  fade: { from: number; to: number }
): SurroundingsBuild {
  const group = new THREE.Group();
  group.name = 'surroundings';
  const up = new THREE.Vector3(0, 1, 0);
  const color = (hex: string, k = 1) => {
    const c = new THREE.Color(hex);
    return [c.r * k, c.g * k, c.b * k];
  };
  const phiOf = (u: number, v: number) => (Math.atan2(v, u) * 180) / Math.PI;
  const insideStadium = (u: number, v: number, pad = 8) => Math.hypot(u, v) < stadiumBase(phiOf(u, v)) + pad;
  const beyond = (u: number, v: number) => Math.hypot(u, v) > fade.to;
  const groundMat = (key: string) =>
    fadeOut(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, vertexColors: true }), fade.from, fade.to, key);

  // chão de base: o que o OSM não cobre (entre áreas e ruas) é chão urbano claro, não buraco
  const base = new THREE.Mesh(new THREE.CircleGeometry(fade.to + 4, 96), groundMat('base'));
  const bc = new THREE.Color('#B9B3A8');
  base.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(base.geometry.attributes.position!.count).fill(0).flatMap(() => [bc.r, bc.g, bc.b]), 3));
  base.rotation.x = -Math.PI / 2;
  base.position.y = -0.95;
  base.receiveShadow = true;
  base.renderOrder = -3;
  base.name = 'surroundings-ground';
  group.add(base);

  // áreas (triangulação 2D): grama, praças, calçadas, estacionamentos
  const areas = new MeshBuilder({ color: 3 });
  for (const a of data.areas) {
    const st = AREA_STYLE[a.kind];
    if (!st || a.pts.length < 4) continue;
    const pts = a.pts.slice(0, -1).map(([u, v]) => new THREE.Vector2(u, v));
    if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    const c = color(st.color, 0.95 + hash1(a.pts.length, a.pts[0]![0]) * 0.08);
    for (const [i, j, l] of tris) for (const idx of [i!, l!, j!]) areas.vertex(toWorld(pts[idx]!.x, pts[idx]!.y, st.y - 0.6), up, { color: c });
  }
  const areaMesh = new THREE.Mesh(areas.build(), groundMat('areas'));
  areaMesh.receiveShadow = true;
  areaMesh.name = 'areas';
  areaMesh.renderOrder = -2;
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
      const eu = ((u1 - u0) / len) * (width * 0.25),
        ev = ((v1 - v0) / len) * (width * 0.25);
      roads.quad(
        [toWorld(u0 - eu + nu, v0 - ev + nv, y), toWorld(u0 - eu - nu, v0 - ev - nv, y), toWorld(u1 + eu - nu, v1 + ev - nv, y), toWorld(u1 + eu + nu, v1 + ev + nv, y)],
        up,
        { color: c }
      );
    }
  };
  for (const r of data.paths) ribbon(r.pts, r.width, -0.24, color('#DDD7CC'));
  for (const r of data.rails) {
    ribbon(r, 3.4, -0.26, color('#8A847A'));
    ribbon(r, 1.6, -0.2, color('#57534D'));
  }
  for (const r of data.roads) {
    const y = r.bridge ? -0.05 : -0.12;
    ribbon(r.pts, r.width + 1.6, y - 0.06, color('#C9C3B8')); // calçada
    ribbon(r.pts, r.width, y, color('#7A7C80', 0.96 + hash1(r.pts.length) * 0.08));
  }
  const roadMesh = new THREE.Mesh(roads.build(), groundMat('roads'));
  roadMesh.receiveShadow = true;
  roadMesh.name = 'roads';
  roadMesh.renderOrder = -1;
  group.add(roadMesh);

  // prédios: volumes claros, sem janela (de cima, de longe, só a massa da vizinhança)
  const bm = new MeshBuilder({ color: 3 });
  for (const b of data.buildings) {
    const ring = b.pts.slice(0, -1);
    if (ring.length < 3) continue;
    const cu = ring.reduce((s, p) => s + p[0], 0) / ring.length,
      cv = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (insideStadium(cu, cv, 30) || beyond(cu, cv)) continue;
    const h = b.h;
    const tone = 0.86 + hash1(cu, cv) * 0.1;
    const wall = color(hash1(cv, cu) > 0.5 ? '#DCD6CB' : '#D0D1CF', tone);
    const roofC = color(b.kind === 'roof' ? '#A39E96' : '#BDB8AE', tone);
    const pts2 = ring.map(([u, v]) => new THREE.Vector2(u, v));
    const cw = THREE.ShapeUtils.isClockWise(pts2);
    for (let i = 0; i < ring.length; i++) {
      const [u0, v0] = ring[i]!,
        [u1, v1] = ring[(i + 1) % ring.length]!;
      const len = Math.hypot(u1 - u0, v1 - v0);
      if (len < 0.01) continue;
      let nu = (v1 - v0) / len,
        nv = -(u1 - u0) / len;
      if (cw) {
        nu = -nu;
        nv = -nv;
      }
      const n = toWorld(nu, nv, 0).normalize();
      const base = b.kind === 'roof' ? h - 1 : -0.6;
      const dark = wall.map((x) => x * 0.8);
      bm.quad([toWorld(u0, v0, base), toWorld(u1, v1, base), toWorld(u1, v1, h), toWorld(u0, v0, h)], n, [{ color: dark }, { color: dark }, { color: wall }, { color: wall }]);
    }
    const ordered = cw ? [...pts2].reverse() : pts2;
    for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(ordered, [])) for (const idx of [i!, l!, j!]) bm.vertex(toWorld(ordered[idx]!.x, ordered[idx]!.y, h), up, { color: roofC });
  }
  const bMat = fadeOut(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, vertexColors: true, side: THREE.DoubleSide }), fade.from, fade.to, 'buildings', true);
  const bMesh = new THREE.Mesh(bm.build(), bMat);
  bMesh.castShadow = true;
  bMesh.receiveShadow = true;
  bMesh.name = 'buildings';
  group.add(bMesh);

  // árvores: as do OSM mais algumas nas áreas verdes (densidade pelo perfil de qualidade)
  const treePts: P[] = data.trees.filter(([u, v]) => !insideStadium(u, v) && !beyond(u, v));
  const density: Record<string, number> = { mata: 1 / 60, parque: 1 / 160, grama: 1 / 800, canteiro: 1 / 320 };
  let seed = 1;
  for (const a of data.areas) {
    const d = density[a.kind];
    if (!d) continue;
    const want = Math.min(300, Math.floor(polyArea(a.pts) * d * q.treeDensity));
    const us = a.pts.map((p) => p[0]),
      vs = a.pts.map((p) => p[1]);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    let placed = 0;
    for (let tries = 0; tries < want * 4 && placed < want; tries++) {
      const u = u0 + hash1(seed, 1) * (u1 - u0),
        v = v0 + hash1(seed, 2) * (v1 - v0);
      seed++;
      if (pointInPoly(u, v, a.pts) && !insideStadium(u, v) && !beyond(u, v)) {
        treePts.push([u, v]);
        placed++;
      }
    }
  }
  const crownGeo = new THREE.IcosahedronGeometry(1, 1);
  crownGeo.scale(1, 0.8, 1);
  crownGeo.translate(0, 1, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.2, 1, 5, 1, true);
  trunkGeo.translate(0, 0.5, 0);
  const crownMat = fadeOut(new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), fade.from, fade.to, 'crowns', true);
  const trunkMat = fadeOut(new THREE.MeshStandardMaterial({ color: '#5E4E3E', roughness: 1 }), fade.from, fade.to, 'trunks', true);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, Math.max(1, treePts.length));
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treePts.length));
  crowns.count = trunks.count = treePts.length;
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);
  treePts.forEach(([u, v], i) => {
    const s = 2.6 + hash1(u, v, 1) * 2.8;
    const h = s * (0.9 + hash1(u, v, 2) * 0.5);
    const p = toWorld(u, v, -0.6);
    m.compose(new THREE.Vector3(p.x, p.y + h * 0.55, p.z), new THREE.Quaternion().setFromAxisAngle(yAxis, hash1(v, u) * 6.28), new THREE.Vector3(s, s, s));
    crowns.setMatrixAt(i, m);
    m.compose(p, new THREE.Quaternion(), new THREE.Vector3(1, h * 0.6, 1));
    trunks.setMatrixAt(i, m);
    // verde de árvore urbana do Rio: médio, pouco saturado, com variação
    col.setHSL(0.24 + hash1(u, 3) * 0.05, 0.26 + hash1(v, 4) * 0.1, 0.19 + hash1(u, v, 5) * 0.07);
    crowns.setColorAt(i, col);
  });
  crowns.castShadow = true;
  crowns.receiveShadow = true;
  trunks.castShadow = true;
  crowns.name = 'trees';
  trunks.name = 'trunks';
  group.add(crowns, trunks);

  return { group };
}
