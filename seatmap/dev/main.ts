/**
 * Página de desenvolvimento do mapa de compra: a cena no navegador, com os mesmos dados do app.
 * Parâmetros: ?stadium=maracana&luz=dia|noite&q=alto|baixo&cam=aerea|alta|perto|dentro|topo
 * (na fase 2 a câmera é livre com o mouse, só para inspecionar; a navegação de verdade é a fase 3).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { StadiumSpec } from '../../src/services/seatmap/types';
import type { Surroundings } from '../web/generator/surroundings';
import type { LightingName } from '../web/lighting';
import { detectQuality, type QualityName } from '../web/quality';
import { Stage } from '../web/stage';
import { polarWorld } from '../web/world';

const params = new URLSearchParams(location.search);
const stadiumId = params.get('stadium') ?? 'maracana';
const lighting = (params.get('luz') as LightingName) ?? 'dia';
const camName = params.get('cam') ?? 'aerea';

type View = { phi: number; width: number; elev: number; target?: [number, number, number] };
/**
 * Vistas de inspeção: ângulo em volta do estádio (φ), largura (m) que precisa caber na tela e
 * inclinação (graus). A distância sai da largura e da proporção da tela (celular em pé ou deitado).
 */
const VIEWS: Record<string, View> = {
  aerea: { phi: 205, width: 360, elev: 50 },
  alta: { phi: 210, width: 380, elev: 72 },
  perto: { phi: 235, width: 230, elev: 40, target: [0, 6, 0] },
  topo: { phi: 180, width: 420, elev: 89 },
  baixa: { phi: 35, width: 300, elev: 16, target: [0, 12, 0] },
  // do nordeste para sudoeste: o maciço da Tijuca ao fundo
  tijuca: { phi: 40, width: 360, elev: 42 },
};

async function main() {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const probe = document.createElement('canvas').getContext('webgl2');
  const quality = (params.get('q') as QualityName) ?? detectQuality(probe);
  const [spec, surroundings] = await Promise.all([
    fetch(`/assets/stadiums/${stadiumId}/seatmap/stadium.spec.json`).then((r) => r.json() as Promise<StadiumSpec>),
    fetch(`/assets/stadiums/${stadiumId}/seatmap/surroundings.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Surroundings>) : null))
      .catch(() => null),
  ]);
  // jogo de demonstração: sábado, 16h no Rio (o preset de noite ignora o horário)
  const matchDate = new Date(params.get('data') ?? '2026-12-05T16:00:00-03:00');
  const t0 = performance.now();
  const stage = new Stage({ canvas, quality, lighting, matchDate });
  stage.load(spec, surroundings ?? { radius: 0, roads: [], paths: [], areas: [], buildings: [], rails: [], trees: [] });
  const readyMs = Math.round(performance.now() - t0);
  // ajuste fino pela URL (calibração da luz): ?env=0.1&sol=3&exp=0.8&hemi=0.3
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined);
  const tune = () => {
    const rig = (stage as unknown as { rig: { sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight } }).rig;
    if (num('env') !== undefined) stage.scene.environmentIntensity = num('env')!;
    if (num('sol') !== undefined) rig.sun.intensity = num('sol')!;
    if (num('hemi') !== undefined) rig.hemi.intensity = num('hemi')!;
    if (num('exp') !== undefined) stage.renderer.toneMappingExposure = num('exp')!;
    if (num('teto') !== undefined) stage.setRoofOpacity(num('teto')!);
    const tm = params.get('tm');
    if (tm) stage.renderer.toneMapping = { aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping }[tm] ?? stage.renderer.toneMapping;
    stage.requestRender();
  };
  tune();

  const controls = new OrbitControls(stage.camera, canvas);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener('change', () => stage.requestRender());

  const setView = (name: string) => {
    if (name === 'dentro') {
      // dentro do estádio: anel inferior Leste olhando para o Oeste
      stage.camera.position.copy(polarWorld(95, 66, 9));
      controls.target.copy(polarWorld(275, 20, 2));
    } else {
      const v = VIEWS[name] ?? VIEWS.aerea!;
      const t = new THREE.Vector3(...(v.target ?? [0, 0, 0]));
      const e = (v.elev * Math.PI) / 180;
      const cam = stage.camera;
      const hHalf = Math.atan(Math.tan(((cam.fov / 2) * Math.PI) / 180) * cam.aspect);
      const dist = v.width / 2 / Math.tan(hHalf);
      cam.position.copy(polarWorld(v.phi, dist * Math.cos(e), dist * Math.sin(e)).add(t));
      controls.target.copy(t);
    }
    controls.update();
    stage.requestRender();
  };
  setView(camName);

  // painel
  const perf = document.getElementById('perf')!;
  stage.onRender = (s) => {
    perf.textContent = `${quality} · ${s.drawCalls} draw calls · ${(s.triangles / 1000).toFixed(0)} mil triângulos · cena pronta em ${readyMs} ms`;
  };
  document.querySelectorAll<HTMLButtonElement>('[data-luz]').forEach((b) =>
    b.addEventListener('click', () => stage.setLighting(b.dataset.luz as LightingName))
  );
  document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.cam!)));
  document.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) =>
    b.addEventListener('click', () => {
      params.set('q', b.dataset.q!);
      location.search = params.toString();
    })
  );
  if (params.has('sempainel')) document.getElementById('panel')!.remove();
  window.addEventListener('resize', () => stage.resize());

  // fps medido por 2 s girando a câmera (só quando pedido: ?fps)
  if (params.has('fps')) {
    let frames = 0;
    const start = performance.now();
    const spin = () => {
      frames++;
      const a = ((performance.now() - start) / 2000) * 0.6;
      stage.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6 / 120);
      stage.camera.lookAt(controls.target);
      stage.renderNow(true);
      if (performance.now() - start < 2000) requestAnimationFrame(spin);
      else {
        const fps = Math.round((frames * 1000) / (performance.now() - start));
        const st = stage.stats; // último quadro rápido: uma passada só da cena
        stage.onRender = undefined;
        stage.renderNow();
        perf.textContent = `${quality} · em movimento: ${fps} fps, ${st.drawCalls} draw calls, ${(st.triangles / 1000).toFixed(0)} mil triângulos por quadro${stage.quality.post ? " · parado: qualidade cheia com GTAO" : ""} · cena pronta em ${readyMs} ms`;
        void a;
        document.body.dataset.ready = '1';
      }
    };
    requestAnimationFrame(spin);
    return;
  }
  // pronto depois de dois quadros (a sombra e o pós já desenhados)
  requestAnimationFrame(() => requestAnimationFrame(() => (document.body.dataset.ready = '1')));
  Object.assign(window, { stage });
}

main().catch((e) => {
  console.error(e);
  document.body.dataset.ready = 'erro';
  document.getElementById('perf')!.textContent = String(e);
});
