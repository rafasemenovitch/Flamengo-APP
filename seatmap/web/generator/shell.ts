/**
 * Acabamento da cena de compra (sem cobertura): o topo da arquibancada fecha num anel branco fino,
 * a fachada externa desce baixa até o chão com as pilastras dos eixos estruturais, e o estádio
 * pousa numa esplanada clara com sombra de contato que se dissolve no fundo do tema do app.
 * Os refletores ficam em suportes discretos sobre o anel.
 */
import * as THREE from 'three';

import { StadiumLayout, inSpan } from '../../../src/services/seatmap/layout';
import type { StadiumSpec } from '../../../src/services/seatmap/types';
import { MeshBuilder, mod360, polarWorld } from '../world';

const STEP = 0.5; // graus
const N = Math.round(360 / STEP);

export interface Envelope {
  /** Raio (m) e altura (m) do topo da arquibancada em cada passo de 0,5°. */
  r: Float64Array;
  h: Float64Array;
  /** Fundo do anel que existe de fato em cada passo (antes de preencher os vãos dos cantos). */
  rawR: Float64Array;
  rawH: Float64Array;
  /** Raio externo do anel branco e da base da fachada. */
  rimOuter: (phi: number) => number;
  rimHeight: (phi: number) => number;
  base: (phi: number) => number;
  maxRadius: number;
}

/**
 * Contorno do topo da arquibancada: o fundo do anel mais externo em cada ângulo. Vãos estreitos
 * entre anéis superiores (cantos) são preenchidos; vãos largos seguem o anel que existe ali.
 */
export function outerEnvelope(spec: StadiumSpec, layout: StadiumLayout): Envelope {
  const r = new Float64Array(N),
    h = new Float64Array(N);
  const ur = new Float64Array(N).fill(NaN),
    uh = new Float64Array(N).fill(NaN);
  for (let i = 0; i < N; i++) {
    const phi = i * STEP;
    for (const t of spec.tiers) {
      if (t.span && !inSpan(t.span, phi)) continue;
      const back = layout.back(t.id, phi);
      const top = layout.rowHeight(t, t.rows);
      if (back > r[i]!) {
        r[i] = back;
        h[i] = top;
      }
      if (t.frontHeight > 8 && !(back < ur[i]!)) {
        ur[i] = back;
        uh[i] = top;
      }
    }
  }
  const rawR = Float64Array.from(r),
    rawH = Float64Array.from(h);
  // preenche vãos de até 12° entre anéis superiores
  const maxGap = Math.round(12 / STEP);
  for (let i = 0; i < N; i++) {
    if (!Number.isNaN(ur[i]!)) continue;
    let a = i,
      b = i,
      len = 0;
    while (Number.isNaN(ur[(a - 1 + N) % N]!) && len < N) {
      a = (a - 1 + N) % N;
      len++;
    }
    len = 0;
    while (Number.isNaN(ur[(b + 1) % N]!) && len < N) {
      b = (b + 1) % N;
      len++;
    }
    const gap = ((b - a + N) % N) + 1;
    if (gap > maxGap || gap >= N) continue;
    const ia = (a - 1 + N) % N,
      ib = (b + 1) % N;
    const k = (((i - a + N) % N) + 1) / (gap + 1);
    const rr = ur[ia]! + (ur[ib]! - ur[ia]!) * k,
      hh = uh[ia]! + (uh[ib]! - uh[ia]!) * k;
    if (rr > r[i]!) {
      r[i] = rr;
      h[i] = Math.max(h[i]!, hh);
    }
  }
  // suaviza ±2°
  const smooth = (src: Float64Array, w: number) => {
    const out = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let k = -w; k <= w; k++) s += src[(i + k + N) % N]!;
      out[i] = s / (2 * w + 1);
    }
    return out;
  };
  const rs = smooth(r, 4),
    hs = smooth(h, 6);
  for (let i = 0; i < N; i++) {
    r[i] = Math.max(r[i]!, rs[i]!) + 0.4;
    h[i] = Math.max(h[i]!, hs[i]!);
  }
  const at = (arr: Float64Array, phi: number) => {
    const x = mod360(phi) / STEP;
    const i = Math.floor(x) % N,
      k = x - Math.floor(x);
    return arr[i]! * (1 - k) + arr[(i + 1) % N]! * k;
  };
  const w = spec.rim.width;
  const rimOuter = (phi: number) => at(r, phi) + w;
  // anel na mesma altura em toda a volta (a do topo mais alto da arquibancada), como a fachada de
  // verdade: onde um trecho do anel de cima é mais baixo (as cativas, por exemplo), a parede de
  // fechamento sobe do fundo dele até o anel e não sobra céu aparecendo pela arquibancada
  let hTop = 0;
  for (let i = 0; i < N; i++) hTop = Math.max(hTop, h[i]!);
  const rimHeight = (_phi: number) => hTop + 1.1;
  const base = (phi: number) => rimOuter(phi) + spec.rim.exterior.batter * rimHeight(phi);
  let maxRadius = 0;
  for (let i = 0; i < N; i++) maxRadius = Math.max(maxRadius, base(i * STEP));
  return { r, h, rawR, rawH, rimOuter, rimHeight, base, maxRadius };
}

export interface ShellBuild {
  group: THREE.Group;
  envelope: Envelope;
  ground: THREE.Mesh;
  floodFaces: THREE.MeshStandardMaterial;
  /** Posição dos refletores (apagados: a cena é sempre de dia). */
  floodPositions: THREE.Vector3[];
  setGroundFade: (inner: number, outer: number) => void;
}

export function buildShell(spec: StadiumSpec, layout: StadiumLayout): ShellBuild {
  const group = new THREE.Group();
  group.name = 'shell';
  const env = outerEnvelope(spec, layout);
  const at = (arr: Float64Array, i: number) => arr[((i % N) + N) % N]!;
  const white = new THREE.Color(spec.rim.color);
  const ext = new THREE.Color(spec.rim.exterior.color);
  const concrete = new THREE.Color('#C3BEB4');
  const col = (c: THREE.Color, k = 1) => ({ color: [c.r * k, c.g * k, c.b * k] });
  const b = new MeshBuilder({ color: 3 });
  const up = new THREE.Vector3(0, 1, 0);
  const radialOut = (phi: number) => polarWorld(phi, 1, 0);

  for (let i = 0; i < N; i++) {
    const p0 = i * STEP,
      p1 = (i + 1) * STEP;
    const r0 = at(env.r, i),
      r1 = at(env.r, i + 1);
    const h0 = at(env.h, i),
      h1 = at(env.h, i + 1);
    const out0 = radialOut(p0),
      out1 = radialOut(p1);
    const in0 = out0.clone().negate(),
      in1 = out1.clone().negate();
    // fechamento: parede do fundo até a altura do anel (para o lado do campo)
    const top0 = env.rimHeight(p0),
      top1 = env.rimHeight(p1);
    b.quad([polarWorld(p0, r0, h0 - 0.2), polarWorld(p1, r1, h1 - 0.2), polarWorld(p1, r1, top1), polarWorld(p0, r0, top0)], [in0, in1, in1, in0], [
      col(concrete, 0.82),
      col(concrete, 0.82),
      col(white, 0.96),
      col(white, 0.96),
    ]);
    // cantos: onde o anel cobre um vão entre anéis superiores, uma rampa contínua liga o fundo
    // da arquibancada que existe ao anel (na cor do anel, lida de cima como parte dele)
    const raw0 = at(env.rawR, i),
      raw1 = at(env.rawR, i + 1);
    if (r0 - raw0 > 2 || r1 - raw1 > 2) {
      const rh0 = at(env.rawH, i),
        rh1 = at(env.rawH, i + 1);
      const slope = new THREE.Vector3(0, 1, 0).add(in0.clone().multiplyScalar(0.6)).normalize();
      b.quad([polarWorld(p0, raw0, rh0 + 0.6), polarWorld(p1, raw1, rh1 + 0.6), polarWorld(p1, r1, top1), polarWorld(p0, r0, top0)], slope, [
        col(white, 0.84),
        col(white, 0.84),
        col(white, 0.95),
        col(white, 0.95),
      ]);
    }
    // anel branco: topo plano
    const o0 = env.rimOuter(p0),
      o1 = env.rimOuter(p1);
    b.quad([polarWorld(p0, r0, top0), polarWorld(p1, r1, top1), polarWorld(p1, o1, top1), polarWorld(p0, o0, top0)], up, col(white));
    // faixa externa do anel (branca) e fachada baixa inclinada até o chão
    const fasciaH = 1.4;
    b.quad([polarWorld(p0, o0, top0 - fasciaH), polarWorld(p0, o0, top0), polarWorld(p1, o1, top1), polarWorld(p1, o1, top1 - fasciaH)], [out0, out0, out1, out1], col(white, 0.97));
    const g0 = env.base(p0),
      g1 = env.base(p1);
    const slope0 = out0.clone().multiplyScalar(1).add(new THREE.Vector3(0, spec.rim.exterior.batter, 0)).normalize(),
      slope1 = out1.clone().add(new THREE.Vector3(0, spec.rim.exterior.batter, 0)).normalize();
    b.quad([polarWorld(p0, o0, top0 - fasciaH), polarWorld(p1, o1, top1 - fasciaH), polarWorld(p1, g1, -0.8), polarWorld(p0, g0, -0.8)], [slope0, slope1, slope1, slope0], [
      col(ext, 0.92),
      col(ext, 0.92),
      col(ext, 0.62),
      col(ext, 0.62),
    ]);
  }
  // pilastras: faixas salientes ao longo da fachada, nos eixos estruturais
  const pil = spec.rim.exterior.pilasters;
  for (let k = 0; k < pil; k++) {
    const phi = spec.columns.startAngle + (k * 360) / pil;
    const half = (1.2 / env.rimOuter(phi)) * (180 / Math.PI);
    const o = env.rimOuter(phi),
      top = env.rimHeight(phi) - 1.4,
      g = env.base(phi);
    for (const [pa, pb] of [
      [phi - half, phi + half],
    ]) {
      const n = radialOut(phi).add(new THREE.Vector3(0, spec.rim.exterior.batter, 0)).normalize();
      b.quad([polarWorld(pa!, o + 0.6, top), polarWorld(pb!, o + 0.6, top), polarWorld(pb!, g + 0.6, -0.8), polarWorld(pa!, g + 0.6, -0.8)], n, [
        col(white, 0.95),
        col(white, 0.95),
        col(white, 0.7),
        col(white, 0.7),
      ]);
      for (const [edge, s] of [
        [pa!, -1],
        [pb!, 1],
      ] as const) {
        const side = polarWorld(edge + 90 * s, 1, 0);
        b.quad([polarWorld(edge, o, top), polarWorld(edge, o + 0.6, top), polarWorld(edge, g + 0.6, -0.8), polarWorld(edge, g, -0.8)], side, col(white, 0.8));
      }
    }
  }
  const shellMat = new THREE.MeshStandardMaterial({ color: '#D9D6CF', roughness: 0.86, metalness: 0, vertexColors: true });
  const shell = new THREE.Mesh(b.build(), shellMat);
  shell.name = 'shell';
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // refletores em suportes discretos sobre o anel, voltados para o campo
  const floodFaces = new THREE.MeshStandardMaterial({ color: '#2B2D31', roughness: 0.35, metalness: 0.4, emissive: '#FFFFFF', emissiveIntensity: 0 });
  const bracket = new THREE.MeshStandardMaterial({ color: '#B9B7B1', roughness: 0.5, metalness: 0.5 });
  const floodPositions: THREE.Vector3[] = [];
  const count = Math.max(8, Math.min(32, Math.round(spec.floodlights.count / 10)));
  for (let k = 0; k < count; k++) {
    const phi = (k * 360) / count + 360 / count / 2;
    const r = at(env.r, Math.round(phi / STEP)) + 0.6;
    const h = env.rimHeight(phi);
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 0.25), bracket);
    post.position.y = 1.3;
    const head = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.3, 0.5), floodFaces);
    head.position.set(0, 2.9, -0.2);
    head.rotation.x = -0.55;
    g.add(post, head);
    g.position.copy(polarWorld(phi, r, h));
    g.lookAt(0, h, 0);
    // sem sombra: os suportes finos fariam riscos longos no gramado com o sol baixo
    post.castShadow = head.castShadow = false;
    group.add(g);
    floodPositions.push(polarWorld(phi, r - 1, h + 3));
  }

  // esplanada: chão claro em volta, com sombra de contato, dissolvendo no fundo (alfa)
  const groundR = env.maxRadius + 24;
  const groundMat = new THREE.MeshStandardMaterial({ color: '#D8D4CB', roughness: 0.95, metalness: 0, transparent: true, depthWrite: false });
  // esmaecimento medido a partir da base da fachada em cada ângulo (m)
  const fade = { inner: { value: 2 }, outer: { value: 16 } };
  const baseTex = new Float32Array(N);
  for (let i = 0; i < N; i++) baseTex[i] = env.base(i * STEP);
  const baseMap = new THREE.DataTexture(baseTex, N, 1, THREE.RedFormat, THREE.FloatType);
  baseMap.needsUpdate = true;
  baseMap.wrapS = THREE.RepeatWrapping;
  groundMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uFadeIn: fade.inner, uFadeOut: fade.outer, uBase: { value: baseMap } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround; uniform float uFadeIn; uniform float uFadeOut; uniform sampler2D uBase;\nfloat gContact = 1.0;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float d = length(vGround.xz);
  float phi = mod(degrees(atan(vGround.x, -vGround.z)) + 360.0, 360.0);
  float base = texture2D(uBase, vec2(phi / 360.0, 0.5)).r;
  float dist = max(0.0, d - base);
  gContact = 1.0 - 0.42 * exp(-dist / 5.0) - 0.12 * exp(-dist / 22.0);
  diffuseColor.rgb *= gContact;
  diffuseColor.a = 1.0 - smoothstep(uFadeIn, uFadeOut, dist);
}`
      );
  };
  groundMat.customProgramCacheKey = () => 'seatmap-ground';
  const ground = new THREE.Mesh(new THREE.CircleGeometry(groundR, 128), groundMat);
  ground.rotation.x = -Math.PI / 2;
  // bem abaixo do gramado (y = 0): a 900 m, 5 cm de separação brigam pela profundidade
  ground.position.y = -0.8;
  ground.receiveShadow = true;
  ground.renderOrder = -1;
  ground.name = 'ground';
  group.add(ground);

  return {
    group,
    envelope: env,
    ground,
    floodFaces,
    floodPositions,
    setGroundFade: (inner, outer) => {
      fade.inner.value = inner;
      fade.outer.value = outer;
    },
  };
}
