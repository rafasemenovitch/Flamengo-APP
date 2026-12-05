/**
 * Página de desenvolvimento do mapa de compra: a cena no navegador, com os mesmos dados do app.
 * Parâmetros: ?stadium=maracana&luz=dia|noite&tema=escuro|claro&q=alto|baixo
 *   &cam=aerea|perto|dentro&destaque=<id do setor>&fps
 * Na fase 2 a câmera é livre com o mouse, só para inspecionar; a navegação é a fase 3.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { StadiumSpec } from '../../src/services/seatmap/types';
import type { LightingName } from '../web/lighting';
import { detectQuality, type QualityName } from '../web/quality';
import { Stage, type ThemeName } from '../web/stage';
import { polarWorld } from '../web/world';

const params = new URLSearchParams(location.search);
const stadiumId = params.get('stadium') ?? 'maracana';
const lighting = (params.get('luz') as LightingName) ?? 'dia';
const theme = (params.get('tema') as ThemeName) ?? 'escuro';
const camName = params.get('cam') ?? 'aerea';
const highlight = params.get('destaque');

/** Fundo e cores da etiqueta pelos tokens do app (bgCanvas, bgRaised, ink, hairline). */
const THEME = {
  escuro: { bg: '#0A0A0B', card: '#151518', ink: '#F5F5F4', ink2: '#A6A6AD', line: '#26262B' },
  claro: { bg: '#F5F5F4', card: '#FFFFFF', ink: '#0A0A0B', ink2: '#4E4E55', line: '#DEDEE2' },
} as const;

/** Etiquetas de demonstração (na fase 5 vêm do SeatMapService, com o preço do plano do torcedor). */
const LABELS: Record<string, { rule: string; from: string }> = {
  'oeste-inferior': { rule: 'Lugar marcado', from: 'R$ 50' },
  'maracana-mais': { rule: 'Lugar marcado', from: 'R$ 206' },
  'norte-inferior': { rule: 'Lugar livre no setor', from: 'R$ 30' },
  'leste-inferior': { rule: 'Lugar livre no setor', from: 'R$ 45' },
  'leste-superior': { rule: 'Lugar livre no setor', from: 'R$ 35' },
};

/** Correção das maiúsculas da Anybody (CLAUDE.md): maiúscula em palavra com minúsculas × 1,163. */
function anybody(text: string) {
  return text
    .split(' ')
    .map((w) => (/[a-zà-ú]/.test(w) ? w.replace(/[A-ZÀ-Ú]/g, (c) => `<span style="font-size:116.3%">${c}</span>`) : w))
    .join(' ');
}

async function main() {
  const t = THEME[theme];
  document.documentElement.style.background = t.bg;
  document.body.style.background = t.bg;
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const probe = document.createElement('canvas').getContext('webgl2');
  const quality = (params.get('q') as QualityName) ?? detectQuality(probe);
  const spec = (await fetch(`/assets/stadiums/${stadiumId}/seatmap/stadium.spec.json`).then((r) => r.json())) as StadiumSpec;
  // jogo de demonstração: sábado, 16h no Rio (o preset de noite ignora o horário)
  const matchDate = new Date(params.get('data') ?? '2026-12-05T16:00:00-03:00');
  const t0 = performance.now();
  const stage = new Stage({ canvas, quality, lighting, theme, matchDate });
  stage.load(spec);
  const readyMs = Math.round(performance.now() - t0);

  const controls = new OrbitControls(stage.camera, canvas);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * 0.49;

  // etiqueta do setor em destaque (na fase 5 é um componente React Native por cima da cena)
  const label = document.getElementById('label')!;
  const placeLabel = () => {
    if (!highlight) return;
    const a = stage.sectorAnchor(highlight);
    if (!a) return;
    const p = stage.project(a);
    label.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    // o cartão nunca sai da tela: 16 px de respiro dos dois lados
    const card = label.querySelector<HTMLElement>('.card');
    if (card) {
      const w = card.offsetWidth;
      const left = Math.min(Math.max(16, p.x - w / 2), window.innerWidth - 16 - w);
      card.style.left = `${Math.round(left - p.x)}px`;
      card.style.transform = 'none';
    }
  };
  controls.addEventListener('change', () => {
    stage.requestRender();
    placeLabel();
  });

  const setView = (name: string) => {
    if (name === 'dentro') {
      stage.camera.position.copy(polarWorld(95, 66, 14));
      controls.target.copy(polarWorld(275, 20, 2));
    } else if (name === 'perto') {
      stage.frame({ elevation: 40, phi: 225, margin: -0.35 });
      controls.target.copy(stage.target);
    } else {
      // tela principal: vista aérea entre 55° e 70°, o estádio inteiro centralizado, norte no alto
      stage.frame({ elevation: 62, phi: 180, margin: 0.02 });
      controls.target.copy(stage.target);
    }
    controls.update();
    stage.requestRender();
  };
  setView(camName);

  if (highlight) {
    stage.setHighlight(highlight);
    const sector = spec.sectors.find((s) => s.id === highlight);
    const info = LABELS[highlight] ?? {
      rule: sector?.seatingRule === 'assentoMarcado' ? 'Lugar marcado' : 'Lugar livre no setor',
      from: '',
    };
    label.innerHTML = `<div class="card"><div class="name">${anybody(sector?.ticketName ?? highlight)}</div><div class="detail">${info.rule}${
      info.from ? ` · a partir de <b>${info.from}</b>` : ''
    }</div></div><i class="dot"></i>`;
    label.style.setProperty('--card', t.card);
    label.style.setProperty('--ink', t.ink);
    label.style.setProperty('--ink2', t.ink2);
    label.style.setProperty('--line', t.line);
    label.hidden = false;
    placeLabel();
  }

  // painel
  const perf = document.getElementById('perf')!;
  stage.onRender = (s) => {
    perf.textContent = `${quality} · ${s.drawCalls} draw calls · ${(s.triangles / 1000).toFixed(0)} mil triângulos · cena pronta em ${readyMs} ms`;
  };
  document.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((b) =>
    b.addEventListener('click', () => {
      const [k, v] = b.dataset.set!.split('=');
      params.set(k!, v!);
      location.search = params.toString();
    })
  );
  if (params.has('sempainel')) document.getElementById('panel')!.remove();
  window.addEventListener('resize', () => {
    stage.resize();
    setView(camName);
    placeLabel();
  });

  // fps medido por 2 s girando a câmera (só quando pedido: ?fps)
  if (params.has('fps')) {
    let frames = 0;
    const start = performance.now();
    const spin = () => {
      frames++;
      stage.camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6 / 120).add(controls.target);
      stage.camera.lookAt(controls.target);
      stage.renderNow(true);
      if (performance.now() - start < 2000) requestAnimationFrame(spin);
      else {
        const fps = Math.round((frames * 1000) / (performance.now() - start));
        const st = stage.stats; // último quadro rápido: uma passada só da cena
        stage.onRender = undefined;
        stage.renderNow();
        perf.textContent = `${quality} · em movimento: ${fps} fps, ${st.drawCalls} draw calls, ${(st.triangles / 1000).toFixed(0)} mil triângulos por quadro${
          stage.quality.post ? ' · parado: qualidade cheia com GTAO' : ''
        } · cena pronta em ${readyMs} ms`;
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
