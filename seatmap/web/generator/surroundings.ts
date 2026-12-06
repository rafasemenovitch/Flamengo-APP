/**
 * Vizinhança do estádio na cena de compra: chão das praças e calçadas, ruas, caminhos, trilhos,
 * prédios e árvores, dos dados reais (OpenStreetMap, ~650 m em volta), e depois o tecido da cidade
 * e o relevo real (picos com altitude) até o horizonte. Não é mapa: só ambienta. A névoa de
 * distância da cena junta tudo com o céu, sem borda e sem fundo preto.
 *
 * Leve: poucas malhas (chão, áreas, ruas, prédios, copas, troncos e relevo), instâncias para as
 * árvores. Fora da escolha de lugar: nada aqui é tocável.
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
 * Prédios de dia: paredes com faixas de janela (vidro escuro, um pouco de reflexo do céu), sem
 * textura nenhuma; teto liso. Dá a escala da cidade quando a câmera inclina.
 */
function buildingMaterial(vertexColors = true) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, vertexColors, side: vertexColors ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBPos; varying vec3 vBNormal;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
{
  vec4 bp = vec4(transformed, 1.0);
  vec3 bn = objectNormal;
  #ifdef USE_INSTANCING
  bp = instanceMatrix * bp;
  bn = mat3(instanceMatrix) * bn;
  #endif
  vBPos = (modelMatrix * bp).xyz;
  vBNormal = normalize(mat3(modelMatrix) * bn);
}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBPos; varying vec3 vBNormal; float gGlass = 0.0;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (abs(vBNormal.y) < 0.5 && vBPos.y > 2.0) {
  vec2 a = abs(vBNormal.x) > abs(vBNormal.z) ? vBPos.zy : vBPos.xy;
  vec2 f = fract(vec2(a.x / 3.4, a.y / 3.1));
  float px = fwidth(a.x / 3.4);
  // janelas só quando dá para ver (de longe viram um tom médio, sem cintilar)
  float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.3, f.y) * step(f.y, 0.85);
  float far = smoothstep(0.25, 0.6, px);
  gGlass = mix(win, 0.42, far);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.19, 0.23), gGlass * 0.78);
}`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.25, gGlass);');
  };
  m.customProgramCacheKey = () => `seatmap-building-day-${vertexColors}`;
  return m;
}

/** Relevo real até o horizonte: soma suave de montes nos picos do OpenStreetMap, cidade nas partes baixas. */
/** Altura do relevo (m) num ponto: soma suave de montes nos picos reais; zero perto do estádio. */
function reliefHeight(peaks: [number, number, number][], inner: number) {
  return (u: number, v: number) => {
    let h = 0;
    for (const [pu, pv, e] of peaks) {
      const sigma = 280 + e * 0.95;
      const d2 = (u - pu) ** 2 + (v - pv) ** 2;
      if (d2 > 9 * sigma * sigma) continue;
      h = Math.max(h, e * Math.exp(-d2 / (sigma * sigma)));
    }
    // a borda de dentro encosta no chão da vizinhança
    return h * THREE.MathUtils.smoothstep(Math.hypot(u, v), inner, inner + 400);
  };
}

/**
 * Cidade além da vizinhança mapeada (de ~650 m a ~2,6 km): quarteirões baixos em grade irregular,
 * alguns prédios altos, nada nos morros. Procedural e sem nome de lugar: só a textura da Zona
 * Norte vista do alto, que a névoa leva ao horizonte. Uma instância por prédio.
 */
function buildDistantCity(height: (u: number, v: number) => number, inner: number, outer: number) {
  const STEP = 42;
  const boxes: { u: number; v: number; w: number; d: number; h: number; rot: number; tone: number }[] = [];
  for (let gu = -outer; gu <= outer; gu += STEP)
    for (let gv = -outer; gv <= outer; gv += STEP) {
      const u = gu + (hash1(gu, gv, 1) - 0.5) * 16,
        v = gv + (hash1(gu, gv, 2) - 0.5) * 16;
      const r = Math.hypot(u, v);
      if (r < inner || r > outer) continue;
      // ruas e praças (vazios) e menos densidade longe
      if (hash1(gu, gv, 3) < 0.3 + 0.3 * (r / outer)) continue;
      if (height(u, v) > 18) continue; // morro: mata, sem prédio
      const tall = hash1(gu, gv, 4) > 0.975;
      boxes.push({
        u,
        v,
        w: 14 + hash1(gu, gv, 5) * 18,
        d: 14 + hash1(gu, gv, 6) * 18,
        // casas e prédios baixos (2 a 4 andares), um ou outro alto
        h: tall ? 26 + hash1(gu, gv, 7) * 26 : 5 + hash1(gu, gv, 8) * 8,
        rot: (hash1(Math.floor(gu / 300), Math.floor(gv / 300), 9) - 0.5) * 0.6,
        tone: hash1(gu, gv, 10),
      });
    }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, buildingMaterial(false), Math.max(1, boxes.length));
  mesh.count = boxes.length;
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    y = new THREE.Vector3(0, 1, 0),
    p = new THREE.Vector3(),
    c = new THREE.Color();
  const tones = ['#D8D2C6', '#CFC9BD', '#E2DCD0', '#C9C2B4', '#D9C7B2', '#C7CDD1', '#E0D4BE'].map((x) => new THREE.Color(x));
  boxes.forEach((b, i) => {
    toWorld(b.u, b.v, -1, p);
    m.compose(p, q.setFromAxisAngle(y, b.rot), new THREE.Vector3(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m);
    c.copy(tones[Math.floor(b.tone * tones.length)]!).multiplyScalar(0.9 + b.tone * 0.12);
    mesh.setColorAt(i, c);
  });
  mesh.name = 'distant-city';
  return mesh;
}

function buildRelief(peaks: [number, number, number][], inner: number, outer: number) {
  const NR = 34,
    NA = 180,
    R0 = inner,
    R1 = outer;
  const radius = (i: number) => R0 * (R1 / R0) ** (i / (NR - 1));
  const height = reliefHeight(peaks, inner);
  const pos: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  const city = new THREE.Color('#A9A69C'),
    forest = new THREE.Color('#4A6B40'),
    rock = new THREE.Color('#6E7363'),
    c = new THREE.Color();
  const w = new THREE.Vector3();
  for (let i = 0; i < NR; i++)
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * Math.PI * 2;
      const r = radius(i);
      const u = r * Math.cos(a),
        v = r * Math.sin(a);
      const h = height(u, v);
      toWorld(u, v, h - 1.0, w);
      pos.push(w.x, w.y, w.z);
      // tecido urbano visto de longe: quarteirões em tons variados e manchas de verde; mata nas encostas
      const n = hash1(Math.floor(u / 80), Math.floor(v / 80));
      c.copy(city).multiplyScalar(0.84 + n * 0.22);
      if (hash1(Math.floor(u / 240), Math.floor(v / 240), 7) > 0.8) c.lerp(forest, 0.5);
      c.lerp(forest, THREE.MathUtils.smoothstep(h, 30, 120)).lerp(rock, THREE.MathUtils.smoothstep(h, 650, 1000) * 0.45);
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
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  m.name = 'relief';
  m.receiveShadow = false;
  return m;
}

export function buildSurroundings(
  data: Surroundings,
  q: Quality,
  /** Raio da base da fachada em cada ângulo φ (graus): nada da vizinhança entra no estádio. */
  stadiumBase: (phi: number) => number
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
  const beyond = (u: number, v: number) => Math.hypot(u, v) > data.radius;
  const groundMat = (_key: string) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, vertexColors: true });

  // chão de base: o que o OSM não cobre (entre áreas e ruas) é chão urbano, não buraco
  const base = new THREE.Mesh(new THREE.CircleGeometry(data.radius + 40, 128), groundMat('base'));
  const bc = new THREE.Color('#ADA79B');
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
    const palette = ['#DCD6CB', '#D0D1CF', '#E3DACB', '#D6C6B1', '#C9CED2', '#E1D6C2'];
    const wall = color(palette[Math.floor(hash1(cv, cu) * palette.length)]!, tone);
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
  const bMat = buildingMaterial();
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
  const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5E4E3E', roughness: 1 });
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

  // depois da vizinhança: cidade e relevo reais até o horizonte (a névoa da cena faz a distância)
  const peaks = data.peaks ?? [];
  group.add(buildRelief(peaks, data.radius + 20, 7000));
  group.add(buildDistantCity(reliefHeight(peaks, data.radius + 20), data.radius + 30, 2600));

  return { group };
}
