/**
 * Luz e céu da cena de compra: sempre de dia, natural. O céu físico (Preetham) aparece de verdade
 * no fundo, com nuvens altas, e uma névoa de distância junta a cidade e o relevo com o horizonte.
 *
 * Sem noite nem refletores acesos: luz artificial atrapalha quem está escolhendo lugar. O horário
 * do jogo só decide de onde vem o sol (data, hora e latitude); se o jogo é à noite ou o sol está
 * baixo, vale uma tarde clara plausível.
 *
 * Para parecer natural e não "reluzente":
 * - sol moderado e um pouco quente, sombra assada uma vez e suave (não preta);
 * - preenchimento forte do céu (hemisférica + ambiente do céu físico por PMREM), como num dia claro
 *   com algumas nuvens: o lado na sombra continua legível;
 * - mapeamento de tons neutro (Khronos PBR Neutral): cores fiéis, brancos sem estourar.
 * Nada é baixado: zero HDR externo.
 */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

import { RAD, polarWorld } from './world';

/** Posição do sol (graus): azimute a partir do norte, no sentido horário, e elevação. */
export function sunPosition(date: Date, lat: number, lng: number) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = Math.floor((date.getTime() - start) / 86400000);
  const B = (2 * Math.PI * (day - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + day)) / 365) * RAD;
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes();
  const solarMin = utcMin + lng * 4 + eot;
  const H = (solarMin / 4 - 180) * RAD;
  const la = lat * RAD;
  const el = Math.asin(Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(decl) * Math.cos(la)) / RAD + 180;
  return { azimuth: ((az % 360) + 360) % 360, elevation: el / RAD };
}

/** Direção (unitária, do chão para o sol) no referencial da cena. */
export function sunDirection(azimuth: number, elevation: number, bearing: number) {
  const phi = azimuth - bearing;
  const ce = Math.cos(elevation * RAD);
  return polarWorld(phi, ce, Math.sin(elevation * RAD)).normalize();
}

/** Exposição e mapeamento de tons da cena (o mesmo em todo lugar, inclusive na foto da vista). */
export const TONE = { mapping: THREE.NeutralToneMapping, exposure: 0.8 };

export interface LightingRig {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Céu e nuvens visíveis (desenhados no fundo, atrás de tudo). */
  sky: THREE.Object3D;
  dispose(): void;
}

/** Cor do horizonte (névoa): o mesmo azul claro e enevoado da base do céu. */
export const HAZE = '#D3DEE8';

/**
 * Nuvens altas: uma cúpula com ruído (fbm) projetado num plano a ~2 km, mais densas longe do sol
 * e mais ralas no alto; sempre desenhadas no fundo (atrás de tudo, sem profundidade).
 */
function buildClouds(sunDir: THREE.Vector3) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { uSun: { value: sunDir.clone() } },
    vertexShader: `varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position + cameraPosition, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 uSun;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { s += a * n(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
      void main() {
        if (vDir.y < 0.01) discard;
        vec2 uv = vDir.xz / vDir.y * 0.55;
        float c = fbm(uv * 1.6 + vec2(3.0, 7.0));
        float d = smoothstep(0.52, 0.78, c);
        // perto do horizonte as nuvens se fundem na névoa; no alto, céu mais limpo
        d *= smoothstep(0.02, 0.12, vDir.y) * (1.0 - 0.45 * smoothstep(0.55, 0.95, vDir.y));
        float lit = 0.82 + 0.18 * max(0.0, dot(normalize(vDir), normalize(uSun)));
        vec3 col = mix(vec3(0.80, 0.83, 0.87), vec3(1.0), smoothstep(0.55, 0.9, c)) * lit;
        gl_FragColor = vec4(col, d * 0.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.name = 'clouds';
  return m;
}

export interface RigOptions {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  matchDate: Date;
  latitude: number;
  longitude: number;
  bearing: number;
  shadowMapSize: number;
  /** Raio que a sombra precisa cobrir (m). */
  shadowRadius: number;
}

/** Valores da luz (a página de dev pode trocar para comparar: ?ajuste=sol,ceu,amb,exp,sombra). */
export const LIGHT = { sun: 3.0, hemi: 0.58, env: 0.16, exposure: TONE.exposure, shadow: 0.68, sky: '#EEF0F2', ground: '#A39A8A' };

export function createLighting(o: RigOptions): LightingRig {
  const { scene, renderer } = o;
  const pmrem = new THREE.PMREMGenerator(renderer);

  // sol do horário do jogo; à noite ou muito baixo, uma tarde clara (alto o bastante para a
  // sombra da marquise não cobrir as arquibancadas de baixo)
  const sp = sunPosition(o.matchDate, o.latitude, o.longitude);
  const el = sp.elevation > 30 ? Math.min(sp.elevation, 68) : 46;
  const az = sp.elevation > 30 ? sp.azimuth : 300;
  const dir = sunDirection(az, el, o.bearing);

  // céu físico só como luz ambiente (reflexos suaves e o azul do céu nas sombras)
  const skyScene = new THREE.Scene();
  const sky = new Sky();
  sky.scale.setScalar(1000);
  const su = sky.material.uniforms as Record<string, { value: unknown }>;
  su.turbidity!.value = 6;
  su.rayleigh!.value = 1.4;
  su.mieCoefficient!.value = 0.005;
  su.mieDirectionalG!.value = 0.7;
  (su.sunPosition!.value as THREE.Vector3).copy(dir);
  skyScene.add(sky);
  const groundEnv = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: '#6b665c' }));
  groundEnv.rotation.x = -Math.PI / 2;
  groundEnv.position.y = -2;
  skyScene.add(groundEnv);
  const env = pmrem.fromScene(skyScene, 0.04).texture;

  const sun = new THREE.DirectionalLight('#FFF3E2', LIGHT.sun);
  sun.position.copy(dir).multiplyScalar(600);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(o.shadowMapSize, o.shadowMapSize);
  const sc = sun.shadow.camera;
  sc.left = -o.shadowRadius;
  sc.right = o.shadowRadius;
  sc.top = o.shadowRadius;
  sc.bottom = -o.shadowRadius;
  sc.near = 200;
  sc.far = 1000;
  sc.updateProjectionMatrix();
  sun.shadow.normalBias = 0.05;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 4;
  // sombra de dia claro: escurece, não apaga
  sun.shadow.intensity = LIGHT.shadow;

  // preenchimento: céu claro em cima, chão quente embaixo
  const hemi = new THREE.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.hemi);

  // céu visível: o mesmo céu físico da luz, desenhado no fundo (o shader do Sky já vai para o
  // plano distante), mais as nuvens
  const skyGroup = new THREE.Group();
  skyGroup.name = 'sky';
  const visibleSky = new Sky();
  visibleSky.scale.setScalar(1000);
  const vu = visibleSky.material.uniforms as Record<string, { value: unknown }>;
  vu.turbidity!.value = 5;
  vu.rayleigh!.value = 1.2;
  vu.mieCoefficient!.value = 0.004;
  vu.mieDirectionalG!.value = 0.75;
  (vu.sunPosition!.value as THREE.Vector3).copy(dir);
  visibleSky.renderOrder = -11;
  visibleSky.frustumCulled = false;
  skyGroup.add(visibleSky, buildClouds(dir));

  scene.add(sun, sun.target, hemi, skyGroup);
  scene.environment = env;
  scene.environmentIntensity = LIGHT.env;
  // névoa de distância: a cidade e o relevo vão clareando até o horizonte
  scene.fog = new THREE.FogExp2(HAZE, 0.00026);
  renderer.toneMapping = TONE.mapping;
  renderer.toneMappingExposure = LIGHT.exposure;
  renderer.shadowMap.needsUpdate = true;

  return {
    sun,
    hemi,
    sky: skyGroup,
    dispose() {
      env.dispose();
      pmrem.dispose();
    },
  };
}
