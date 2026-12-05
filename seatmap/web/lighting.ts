/**
 * Luz da cena de compra. O fundo é o do tema do app (sem céu, sem horizonte, sem névoa); o céu
 * só ilumina.
 * - dia: sol na posição real (data, hora e latitude do jogo), céu físico (Sky, Preetham) virando
 *   luz ambiente por PMREM, sombra assada uma vez;
 * - noite: refletores nos suportes do anel branco (spots sem sombra, para caber no celular),
 *   ambiente escuro com o reflexo dos refletores.
 * Nada é baixado: zero HDR externo.
 */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

import { RAD, polarWorld } from './world';

export type LightingName = 'dia' | 'noite';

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

export interface LightingRig {
  /** Exposição base do preset. */
  exposure(): number;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  floods: THREE.SpotLight[];
  apply(name: LightingName): void;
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
  /** Refletores: posição de cada suporte no anel. */
  floodPositions: THREE.Vector3[];
  onEmissive: (night: boolean) => void;
}

export function createLighting(o: RigOptions): LightingRig {
  const { scene, renderer } = o;
  const pmrem = new THREE.PMREMGenerator(renderer);

  // ── dia: o céu só vira luz ambiente
  const sp = sunPosition(o.matchDate, o.latitude, o.longitude);
  // Jogo à noite ou sol muito baixo: o preset de dia usa um fim de tarde plausível.
  const el = sp.elevation > 12 ? sp.elevation : 34;
  const az = sp.elevation > 12 ? sp.azimuth : 290;
  const dir = sunDirection(az, el, o.bearing);
  const skyScene = new THREE.Scene();
  const sky = new Sky();
  sky.scale.setScalar(1000);
  const su = sky.material.uniforms as Record<string, { value: unknown }>;
  su.turbidity!.value = 3.2;
  su.rayleigh!.value = 1.1;
  su.mieCoefficient!.value = 0.0035;
  su.mieDirectionalG!.value = 0.82;
  (su.sunPosition!.value as THREE.Vector3).copy(dir);
  skyScene.add(sky);
  const groundEnv = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: '#4d4a43' }));
  groundEnv.rotation.x = -Math.PI / 2;
  groundEnv.position.y = -2;
  skyScene.add(groundEnv);
  const envDay = pmrem.fromScene(skyScene, 0.02).texture;

  // ── noite: ambiente escuro com os refletores acesos em volta
  const nightEnvScene = new THREE.Scene();
  nightEnvScene.background = new THREE.Color('#05060A');
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 15.4, 14.6) });
  for (const p of o.floodPositions) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(6, 1.6, 1), lampMat);
    b.position.copy(p).multiplyScalar(0.3);
    b.lookAt(0, b.position.y, 0);
    nightEnvScene.add(b);
  }
  const envNight = pmrem.fromScene(nightEnvScene, 0.04).texture;

  const sun = new THREE.DirectionalLight('#FFF1DA', 4.0);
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
  sun.shadow.radius = 3;
  sun.shadow.intensity = 0.85;

  const hemi = new THREE.HemisphereLight('#CFE0F5', '#6E7A52', 0.42);

  // refletores: um subconjunto dos suportes vira luz de verdade (o resto é só o brilho)
  const floods: THREE.SpotLight[] = [];
  const step = Math.max(1, Math.round(o.floodPositions.length / 10));
  o.floodPositions.forEach((p, i) => {
    if (i % step) return;
    // cone fechado mirando o campo: as arquibancadas logo abaixo do refletor ficam fora do cone
    const s = new THREE.SpotLight('#F4F1FF', 0, 0, 36 * RAD, 0.7, 1.3);
    s.position.copy(p);
    // mira um pouco além do centro, para iluminar também a arquibancada do outro lado
    s.target.position.set(-p.x * 0.3, 0, -p.z * 0.3);
    s.castShadow = false;
    floods.push(s);
    scene.add(s, s.target);
  });

  scene.add(sun, sun.target, hemi);

  let current: LightingName = 'dia';
  function apply(name: LightingName) {
    current = name;
    const night = name === 'noite';
    sun.visible = !night;
    scene.environment = night ? envNight : envDay;
    scene.environmentIntensity = night ? 0.4 : 0.05;
    hemi.intensity = night ? 0.18 : 0.42;
    hemi.color.set(night ? '#7F8FB5' : '#CFE0F5');
    hemi.groundColor.set(night ? '#2A2622' : '#6E7A52');
    for (const f of floods) f.intensity = night ? 520 : 0;
    scene.fog = null;
    renderer.toneMappingExposure = night ? 1.0 : 0.85;
    renderer.shadowMap.needsUpdate = true;
    o.onEmissive(night);
  }

  return {
    exposure: () => (current === 'noite' ? 1.0 : 0.85),
    sun,
    hemi,
    floods,
    apply,
    dispose() {
      envDay.dispose();
      envNight.dispose();
      pmrem.dispose();
    },
  };
}
