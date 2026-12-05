/**
 * Luz e ambiente. Dois presets:
 * - dia: sol na posição real (data, hora e latitude do jogo), céu físico (Sky, modelo de
 *   Preetham) virando luz ambiente por PMREM, sombra da cobertura assada uma vez;
 * - noite: céu escuro com o brilho da cidade no horizonte, refletores na borda interna da
 *   cobertura (spots sem sombra, para caber no celular), membrana acesa por dentro.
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

function nightDome() {
  const geo = new THREE.SphereGeometry(4800, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {},
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      void main(){
        float y = max(vDir.y, 0.0);
        vec3 zen = vec3(0.012, 0.016, 0.035);
        vec3 hor = vec3(0.07, 0.065, 0.085);
        vec3 glow = vec3(0.16, 0.10, 0.06);
        vec3 c = mix(hor, zen, pow(y, 0.45));
        c += glow * exp(-y * 14.0) * 0.9;
        vec2 g = floor(vec2(atan(vDir.z, vDir.x) * 260.0, vDir.y * 260.0));
        float s = step(0.9975, h(g)) * smoothstep(0.08, 0.4, y);
        c += vec3(s) * 0.6;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'night-dome';
  m.frustumCulled = false;
  return m;
}

export interface LightingRig {
  /** Exposição base do preset (a câmera ajusta em cima dela). */
  exposure(): number;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sky: Sky;
  dome: THREE.Mesh;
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
  /** Borda interna da cobertura: onde ficam os refletores. */
  floodRing: (phi: number) => { r: number; h: number };
  floodCount: number;
  onEmissive: (night: boolean) => void;
}

export function createLighting(o: RigOptions): LightingRig {
  const { scene, renderer } = o;
  const pmrem = new THREE.PMREMGenerator(renderer);

  // ── dia
  const sp = sunPosition(o.matchDate, o.latitude, o.longitude);
  // Jogo à noite ou sol muito baixo: o preset de dia usa um fim de tarde plausível.
  const el = sp.elevation > 12 ? sp.elevation : 28;
  const az = sp.elevation > 12 ? sp.azimuth : 300;
  const dir = sunDirection(az, el, o.bearing);

  const sky = new Sky();
  sky.scale.setScalar(4500);
  const su = sky.material.uniforms as Record<string, { value: unknown }>;
  su.turbidity!.value = 3.2;
  su.rayleigh!.value = 1.1;
  su.mieCoefficient!.value = 0.0035;
  su.mieDirectionalG!.value = 0.82;
  (su.sunPosition!.value as THREE.Vector3).copy(dir);
  sky.name = 'sky';
  // o céu de Preetham sai muito claro para o tone mapping: escala só o fundo (a luz ambiente
  // vem do PMREM e tem a própria intensidade)
  sky.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= 0.42;\n#include <tonemapping_fragment>');
  };

  const skyScene = new THREE.Scene();
  const skyClone = new Sky();
  skyClone.scale.setScalar(1000);
  Object.assign((skyClone.material.uniforms as Record<string, { value: unknown }>), {});
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'])
    (skyClone.material.uniforms as Record<string, { value: unknown }>)[k]!.value = su[k]!.value;
  ((skyClone.material.uniforms as Record<string, { value: THREE.Vector3 }>).sunPosition!.value).copy(dir);
  skyScene.add(skyClone);
  // chão neutro no ambiente, para a luz de baixo não vir azul do céu
  const groundEnv = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: '#4d4a43' }));
  groundEnv.rotation.x = -Math.PI / 2;
  groundEnv.position.y = -2;
  skyScene.add(groundEnv);
  const envDay = pmrem.fromScene(skyScene, 0.02).texture;

  // ── noite
  const dome = nightDome();
  const nightEnvScene = new THREE.Scene();
  const dome2 = nightDome();
  dome2.scale.setScalar(0.2);
  nightEnvScene.add(dome2);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13.2, 12) });
  for (let i = 0; i < 24; i++) {
    const phi = (i * 360) / 24;
    const { r, h } = o.floodRing(phi);
    const b = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 1.2), ringMat);
    b.position.copy(polarWorld(phi, r, h));
    b.lookAt(0, h, 0);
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
  sc.near = 100;
  sc.far = 1200;
  sc.updateProjectionMatrix();
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 3;
  sun.shadow.intensity = 0.9;

  const hemi = new THREE.HemisphereLight('#CFE0F5', '#6E7A52', 0.42);

  const floods: THREE.SpotLight[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const phi = (i * 360) / n + 18;
    const { r, h } = o.floodRing(phi);
    const s = new THREE.SpotLight('#F4F1FF', 0, 0, 62 * RAD, 0.85, 2);
    s.position.copy(polarWorld(phi, r - 2, h - 1));
    // aponta um pouco além do centro, para iluminar também a arquibancada do outro lado
    s.target.position.copy(polarWorld(phi + 180, r * 0.18, 0));
    s.castShadow = false;
    floods.push(s);
    scene.add(s, s.target);
  }

  sky.layers.set(1);
  dome.layers.set(1);
  scene.add(sun, sun.target, hemi, sky, dome);

  let current: LightingName = 'dia';
  function apply(name: LightingName) {
    current = name;
    const night = name === 'noite';
    sky.visible = !night;
    dome.visible = night;
    sun.visible = !night;
    scene.environment = night ? envNight : envDay;
    scene.environmentIntensity = night ? 0.55 : 0.05;
    hemi.intensity = night ? 0.12 : 0.42;
    hemi.color.set(night ? '#7F8FB5' : '#CFE0F5');
    hemi.groundColor.set(night ? '#2A2622' : '#6E7A52');
    for (const f of floods) f.intensity = night ? 5200 : 0;
    scene.fog = night ? new THREE.FogExp2('#0F1119', 0.00022) : new THREE.FogExp2('#C6D3E0', 0.000115);
    renderer.toneMappingExposure = night ? 1.0 : 0.85;
    renderer.shadowMap.needsUpdate = true;
    o.onEmissive(night);
  }

  return {
    exposure: () => (current === 'noite' ? 1.0 : 0.85),
    sun,
    hemi,
    sky,
    dome,
    floods,
    apply,
    dispose() {
      envDay.dispose();
      envNight.dispose();
      pmrem.dispose();
    },
  };
}
