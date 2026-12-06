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
  /** Branco do acabamento (divisórias entre setores). */
  white?: string;
  /** Cor de seleção do app (destaque de setor). */
  highlight?: string;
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
    // branco de concreto pintado (~80% de reflexo), não branco puro: de longe não "acende"
    uWhite: { value: new THREE.Color(p.white ?? '#F3F1EC').multiplyScalar(0.84) },
    uPremiumFloor: { value: new THREE.Color('#4A4A50') },
    /** Setor em destaque (índice na especificação; −1 = nenhum) e a cor de seleção do app. */
    uHighlight: { value: -1 },
    uHighlightColor: { value: new THREE.Color(p.highlight ?? '#C8102E') },
    uHighlightBlock: { value: -1 },
    uFocus: { value: -1 },
    /** Áreas marcadas: 0 nenhuma, 1 setores à venda (estádio), 2 blocos do setor em foco. */
    uAreas: { value: 1 },
    uAreaFill: { value: new THREE.Color('#F2B3BB') },
    uAreaLine: { value: new THREE.Color('#141416') },
    uState: { value: new Array(64).fill(0) },
    /** Blocos com cadeiras de verdade (instanciadas): o degrau fica sem as cadeiras pintadas. */
    uHide: { value: new Array(6).fill(-1) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aSeat; attribute vec3 aVom; attribute float aAO; attribute float aSeed; attribute vec3 aSector; attribute vec4 aEdge;
varying vec4 vSeat; varying vec3 vVom; varying float vAO; varying float vSeed; varying vec3 vSector; varying vec4 vEdge;`
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSeat = aSeat; vVom = aVom; vAO = aAO; vSeed = aSeed; vSector = aSector; vEdge = aEdge;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vSeat; varying vec3 vVom; varying float vAO; varying float vSeed; varying vec3 vSector; varying vec4 vEdge;
uniform vec3 uWhite; uniform vec3 uPremiumFloor; uniform float uHighlight; uniform vec3 uHighlightColor;
uniform float uHighlightBlock; uniform float uFocus; uniform float uState[64]; uniform float uHide[6];
uniform float uAreas; uniform vec3 uAreaFill; uniform vec3 uAreaLine;
float gSectorLine = 0.0; float gBlockLine = 0.0; float gRingLine = 0.0;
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
  vec3 floorC = vSector.y > 0.5 ? uPremiumFloor : uConcrete;
  if (vSeat.z > 1.5) {
    // divisória entre setores: faixa branca fina
    col = uWhite * (f < 0.5 ? 1.0 : 0.9);
  } else if (vSeat.z < 0.5) {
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
      col = mix(floorC, seatCol * 0.82, pan);
      gSeatMask = pan * inSeat;
      gLocalAO = mix(1.0, 0.7, smoothstep(0.7, 1.0, t));
    } else {
      float t = (f - 0.5) * 2.0;
      float back = smoothstep(0.12, 0.22, t);
      col = mix(uConcreteDark, seatCol, back);
      gSeatMask = back * inSeat;
      gLocalAO = mix(0.75, 1.0, t);
    }
    // de longe: a cor média da faixa (gradiente amarelo → azul pela profundidade), com um
    // mosqueado leve por grupos de cadeiras; assim os blocos e setores ficam legíveis
    vec3 group = seatColor(floor(su / 6.0) * 6.0 + 0.5, floor(r / 3.0) * 3.0 + 0.5);
    vec3 avg = mix(floorC, seatAverage(), 0.86);
    float veryFar = smoothstep(0.6, 2.2, max(dSu / 6.0, dRow));
    vec3 mottled = mix(mix(mix(floorC, group, 0.86), avg, 0.55), avg, veryFar);
    col = mix(col, mottled, far);
    gSeatMask = mix(gSeatMask, 0.6, far);
    gLocalAO = mix(gLocalAO, 0.88, far);
    // vomitório: as duas fileiras ficam sem cadeira e o espelho vira a boca do túnel
    if (vVom.x >= 0.0 && abs(su - vVom.x) < vVom.z && (abs(r - vVom.y) < 0.5 || abs(r - (vVom.y - 1.0)) < 0.5)) {
      col = f < 0.5 ? uConcrete * 0.9 : vec3(0.025);
      gSeatMask = 0.0;
    }
    // bloco com cadeiras de verdade: só o degrau (piso de concreto e espelho)
    bool hidden = false;
    for (int k = 0; k < 6; k++) if (uHide[k] >= 0.0 && abs(vSector.z - uHide[k]) < 0.5) hidden = true;
    if (hidden) {
      col = f < 0.5 ? floorC * 0.97 : uConcrete * 0.78;
      gSeatMask = 0.0;
      gLocalAO = f < 0.5 ? mix(1.0, 0.75, smoothstep(0.35, 0.5, f)) : 0.85;
    }
    // linhas com largura mínima em pixels: blocos (concreto claro) e setores (branco)
    float ew = max(0.4, dSu * 1.4);
    float dStart = su, dEnd = vEdge.x - su;
    float lS = 1.0 - smoothstep(ew * 0.55, ew, dStart);
    float lE = 1.0 - smoothstep(ew * 0.55, ew, dEnd);
    float blockLine = max(lS * step(0.5, vEdge.y), lE * step(0.5, vEdge.z));
    float sectorLine = max(lS * step(1.5, vEdge.y), lE * step(1.5, vEdge.z));
    col = mix(col, uConcrete * 1.08, blockLine * 0.8);
    col = mix(col, uWhite, sectorLine);
    // contornos das áreas marcadas, um pouco mais grossos (≥ 2 px)
    float aw = max(0.5, dSu * 2.4);
    float aS = 1.0 - smoothstep(aw * 0.6, aw, dStart);
    float aE = 1.0 - smoothstep(aw * 0.6, aw, dEnd);
    gBlockLine = max(aS * step(0.5, vEdge.y), aE * step(0.5, vEdge.z));
    gSectorLine = max(aS * step(1.5, vEdge.y), aE * step(1.5, vEdge.z));
    // contorno de cada anel: frente da primeira fileira e fundo da última
    float rw = max(0.12, dRow * 1.4);
    float ringLine = max(1.0 - smoothstep(rw * 0.55, rw, rowc), 1.0 - smoothstep(rw * 0.55, rw, vEdge.w - rowc));
    col = mix(col, uWhite, ringLine);
    float arw = max(0.16, dRow * 2.4);
    gRingLine = max(1.0 - smoothstep(arw * 0.6, arw, rowc), 1.0 - smoothstep(arw * 0.6, arw, vEdge.w - rowc));
    gSeatMask *= 1.0 - max(sectorLine, ringLine);
  }
  // estado do setor: 1 = fora da venda (neutro), 2 = esgotado (apagado)
  int si = int(vSector.x + 0.5);
  float st = (vSector.x >= 0.0 && si < 64) ? uState[si] : 0.0;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  if (st > 1.5) col = mix(col, vec3(lum * 0.55), 0.85);
  else if (st > 0.5) col = mix(col, vec3(lum * 0.9 + 0.04), 0.7);
  // foco num setor: os outros recuam (mais escuros e menos saturados)
  if (uFocus >= 0.0 && vSector.x >= 0.0 && abs(vSector.x - uFocus) > 0.5) col = mix(col, vec3(lum), 0.55) * 0.62;
  // áreas marcadas: vermelho claro por cima das cadeiras e contorno preto (setor ou bloco)
  bool seatsHere = vSeat.z > 0.5 && vSeat.z < 1.5;
  if (uAreas > 0.5 && vSector.x >= 0.0 && seatsHere) {
    bool area = uAreas < 1.5 ? st < 0.5 : (uFocus >= 0.0 && abs(vSector.x - uFocus) < 0.5);
    if (area) {
      // vermelho claro de verdade (não roxo sobre o azul): só um traço da textura das cadeiras
      float tex = clamp(lum / 0.45, 0.0, 1.3);
      // de perto (cadeira grande na tela) o vermelho some e ficam as cadeiras e o contorno
      float seatPx = max(fwidth(vSeat.x), fwidth(vSeat.y) * 2.5);
      float fillK = smoothstep(0.006, 0.035, seatPx);
      col = mix(col, uAreaFill * mix(0.84, 1.04, tex), fillK);
      float line = uAreas < 1.5 ? max(gSectorLine, gRingLine) : max(max(gBlockLine, gSectorLine), gRingLine);
      col = mix(col, uAreaLine, line);
      gSeatMask *= 1.0 - line;
    } else if (uAreas < 1.5) {
      // fora da venda ou esgotado: contorno também, sem o vermelho
      col = mix(col, uAreaLine, max(gSectorLine, gRingLine) * 0.85);
    }
  }
  // destaque do setor ou do bloco escolhido: cor de seleção do app sobre as cadeiras
  bool bare = false;
  for (int k = 0; k < 6; k++) if (uHide[k] >= 0.0 && abs(vSector.z - uHide[k]) < 0.5) bare = true;
  if (!bare && ((uHighlight >= 0.0 && abs(vSector.x - uHighlight) < 0.5) || (uHighlightBlock >= 0.0 && abs(vSector.z - uHighlightBlock) < 0.5)))
    col = mix(col, uHighlightColor, 0.74) * 1.12;
  diffuseColor.rgb = col;
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(0.92, 0.66, gSeatMask);`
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
  return Object.assign(m, { userData: { uniforms } });
}

/** Concreto e estrutura: a oclusão assada vem nas cores dos vértices. */
export function concreteMaterial(color = '#C3BEB4', roughness = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, vertexColors: true });
}

/** Membrana da cobertura: branca, fosca, levemente translúcida . */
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
  // vidro claro e pouco metálico: de fora se vê o interior aceso dos camarotes
  return new THREE.MeshStandardMaterial({
    color: '#3A4A55',
    roughness: 0.05,
    metalness: 0.3,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    emissive: new THREE.Color('#FFE2B8'),
    emissiveIntensity: 0.12,
  });
}

export function steelMaterial(color = '#3A3D42') {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.6 });
}
