/**
 * Luz da cena de compra: sempre de dia, natural. O fundo é o do tema do app; o céu só ilumina.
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
  dispose(): void;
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

  scene.add(sun, sun.target, hemi);
  scene.environment = env;
  scene.environmentIntensity = LIGHT.env;
  scene.fog = null;
  renderer.toneMapping = TONE.mapping;
  renderer.toneMappingExposure = LIGHT.exposure;
  renderer.shadowMap.needsUpdate = true;

  return {
    sun,
    hemi,
    dispose() {
      env.dispose();
      pmrem.dispose();
    },
  };
}
