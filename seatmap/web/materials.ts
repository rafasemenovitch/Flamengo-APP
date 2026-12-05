/**
 * Materiais da cena (PBR). As cores das cadeiras vêm da especificação (cores reais do estádio).
 *
 * O material das arquibancadas desenha cada cadeira no shader: a cor de cada uma sai de um
 * hash (assento, fileira, bloco) com os pesos da paleta pela profundidade do anel, com fresta
 * entre cadeiras, encosto no espelho do degrau, escadas, vomitórios e oclusão assada. De longe,
 * a mistura vira a cor média para não cintilar.
 */
import * as THREE from 'three';

export interface SeatPalette {
  colors: string[];
  front: number[];
  back: number[];
}

const CONCRETE = new THREE.Color('#C9C4B9');
const CONCRETE_DARK = new THREE.Color('#5F5B55');

function vec4(a: number[]) {
  return new THREE.Vector4(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
}

export function bowlMaterial(p: SeatPalette) {
  const colors = [0, 1, 2, 3].map((i) => new THREE.Color(p.colors[i] ?? p.colors[0] ?? '#888888'));
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  const uniforms = {
    uPal: { value: colors },
    uFront: { value: vec4(p.front) },
    uBack: { value: vec4(p.back) },
    uConcrete: { value: CONCRETE.clone() },
    uConcreteDark: { value: CONCRETE_DARK.clone() },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aSeat; attribute vec3 aVom; attribute float aAO; attribute float aSeed;
varying vec4 vSeat; varying vec3 vVom; varying float vAO; varying float vSeed;`
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSeat = aSeat; vVom = aVom; vAO = aAO; vSeed = aSeed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vSeat; varying vec3 vVom; varying float vAO; varying float vSeed;
uniform vec3 uPal[4]; uniform vec4 uFront; uniform vec4 uBack; uniform vec3 uConcrete; uniform vec3 uConcreteDark;
float seatHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
vec4 seatWeights() { vec4 w = mix(uFront, uBack, clamp(vSeat.w, 0.0, 1.0)); return w / max(1e-4, w.x + w.y + w.z + w.w); }
vec3 seatColor(float idx, float row) {
  float h = seatHash(vec3(idx, row, vSeed * 97.0));
  vec4 w = seatWeights();
  return h < w.x ? uPal[0] : h < w.x + w.y ? uPal[1] : h < w.x + w.y + w.z ? uPal[2] : uPal[3];
}
vec3 seatAverage() { vec4 w = seatWeights(); return w.x * uPal[0] + w.y * uPal[1] + w.z * uPal[2] + w.w * uPal[3]; }
float gSeatMask = 0.0; float gLocalAO = 1.0;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float rowc = vSeat.y; float r = floor(rowc); float f = fract(rowc);
  float su = vSeat.x;
  vec3 col;
  float dSu = fwidth(su); float dRow = fwidth(rowc);
  if (vSeat.z < 0.5) {
    // escada entre blocos: concreto com a quina de cada degrau
    float stepEdge = f < 0.5 ? 1.0 : 0.8;
    col = uConcrete * stepEdge * (0.92 + 0.08 * seatHash(vec3(floor(su * 2.0), r, 3.0)));
  } else {
    float idx = floor(su); float cx = fract(su);
    float e = max(dSu, 0.002);
    float inSeat = smoothstep(0.07 - e, 0.07 + e, cx) * (1.0 - smoothstep(0.93 - e, 0.93 + e, cx));
    vec3 sc = seatColor(idx, r);
    vec3 seatCol = mix(uConcreteDark, sc, inSeat);
    float far = smoothstep(0.3, 0.85, max(dSu, dRow * 2.5));
    if (f < 0.5) {
      float t = f * 2.0;
      float pan = smoothstep(0.34 - dRow * 2.0, 0.38 + dRow * 2.0, t);
      col = mix(uConcrete, seatCol * 0.82, pan);
      gSeatMask = pan * inSeat;
      gLocalAO = mix(1.0, 0.7, smoothstep(0.7, 1.0, t));
    } else {
      float t = (f - 0.5) * 2.0;
      float back = smoothstep(0.12, 0.22, t);
      col = mix(uConcreteDark, seatCol, back);
      gSeatMask = back * inSeat;
      gLocalAO = mix(0.75, 1.0, t);
    }
    // de longe: mosqueado por grupos de cadeiras (como nas fotos aéreas), depois a média
    vec3 group = seatColor(floor(su / 5.0) * 5.0 + 0.5, floor(r / 2.0) * 2.0 + 0.5);
    vec3 avg = mix(uConcrete, seatAverage(), 0.86);
    float veryFar = smoothstep(0.9, 3.0, max(dSu / 5.0, dRow));
    vec3 mottled = mix(mix(uConcrete, group, 0.86), avg, veryFar);
    col = mix(col, mottled, far);
    gSeatMask = mix(gSeatMask, 0.6, far);
    gLocalAO = mix(gLocalAO, 0.88, far);
    // vomitório: as duas fileiras ficam sem cadeira e o espelho vira a boca do túnel
    if (vVom.x >= 0.0 && abs(su - vVom.x) < vVom.z && (abs(r - vVom.y) < 0.5 || abs(r - (vVom.y - 1.0)) < 0.5)) {
      col = f < 0.5 ? uConcrete * 0.9 : vec3(0.025);
      gSeatMask = 0.0;
    }
  }
  diffuseColor.rgb = col;
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(0.92, 0.42, gSeatMask);`
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
{
  float ao = vAO * gLocalAO;
  reflectedLight.indirectDiffuse *= ao;
  reflectedLight.indirectSpecular *= ao;
  reflectedLight.directDiffuse *= mix(1.0, ao, 0.45);
}`
      );
  };
  m.customProgramCacheKey = () => 'seatmap-bowl';
  return m;
}

/** Concreto e estrutura: a oclusão assada vem nas cores dos vértices. */
export function concreteMaterial(color = '#C3BEB4', roughness = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, vertexColors: true });
}

/** Membrana da cobertura: branca, fosca, levemente translúcida (brilha por dentro à noite). */
export function membraneMaterial(color: string) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.62,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#FFF6E8'),
    emissiveIntensity: 0,
    vertexColors: true,
  });
}

export function glassMaterial() {
  return new THREE.MeshStandardMaterial({
    color: '#22303A',
    roughness: 0.06,
    metalness: 0.85,
    transparent: true,
    opacity: 0.72,
    emissive: new THREE.Color('#FFD9A0'),
    emissiveIntensity: 0,
  });
}

export function steelMaterial(color = '#3A3D42') {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.6 });
}

/** Superfícies do entorno, com a cor por vértice (variação e oclusão). */
export function groundMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
}

/**
 * Prédios do entorno: volumes claros. À noite, janelas acesas ao acaso (emissivo no shader,
 * só nas paredes), sem textura nenhuma.
 */
export function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, vertexColors: true });
  const uniforms = { uNight: { value: 0 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos; varying vec3 vWorldNormal;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWorldPos; varying vec3 vWorldNormal; uniform float uNight;
float bHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNight > 0.0 && abs(vWorldNormal.y) < 0.5) {
  vec2 a = abs(vWorldNormal.x) > abs(vWorldNormal.z) ? vWorldPos.zy : vWorldPos.xy;
  vec2 cell = floor(vec2(a.x / 3.2, a.y / 3.2));
  vec2 in_ = fract(vec2(a.x / 3.2, a.y / 3.2));
  float win = step(0.22, in_.x) * step(in_.x, 0.78) * step(0.3, in_.y) * step(in_.y, 0.8);
  float lit = step(0.62, bHash(vec3(cell, floor(vWorldPos.x * 0.05 + vWorldPos.z * 0.07))));
  float warm = bHash(vec3(cell.yx, 9.0));
  totalEmissiveRadiance += uNight * win * lit * mix(vec3(1.0, 0.78, 0.5), vec3(0.85, 0.9, 1.0), warm) * 1.6 * step(0.5, a.y);
}`
      );
  };
  m.customProgramCacheKey = () => 'seatmap-building';
  return Object.assign(m, { userData: { uniforms } });
}
