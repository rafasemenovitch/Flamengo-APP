/**
 * Página de desenvolvimento do mapa de compra: a cena no navegador, com os mesmos dados do app,
 * a navegação de verdade (fase 3) e uma interface mínima no lugar da do app: breadcrumb, voltar e
 * etiqueta do toque longo. Na fase 5 essa interface é React Native por cima da WebView.
 *
 * Parâmetros: ?stadium=maracana&tema=escuro|claro&q=alto|baixo
 *   &movimento=reduzido&destaque=<setor>&ir=<setor>[/<bloco>]&esgotado=<setores>&fps&sempainel
 */
import * as THREE from 'three';

import { bestSeats, generateAvailability, type Scenario } from '../../src/services/seatmap/occupancy';
import type { StadiumSpec, Surroundings } from '../../src/services/seatmap/types';
import { SeatMapController } from '../web/controller';
import type { FromScene, NavTarget, SectorSaleState } from '../web/protocol';
import { detectQuality, type QualityName } from '../web/quality';
import { LIGHT } from '../web/lighting';
import { Stage, type ThemeName } from '../web/stage';
import { DevUI, PRICE } from './ui';

const params = new URLSearchParams(location.search);
const stadiumId = params.get('stadium') ?? 'maracana';
const theme = (params.get('tema') as ThemeName) ?? 'escuro';
// ?ajuste=sol,ceu,amb,exp,sombra[,corCeu,corChao]: compara valores de luz (só na página de dev)
{
  const a = (params.get('ajuste') ?? '').split(',');
  const n = (i: number, k: 'sun' | 'hemi' | 'env' | 'exposure' | 'shadow') => a[i] && (LIGHT[k] = Number(a[i]));
  n(0, 'sun'); n(1, 'hemi'); n(2, 'env'); n(3, 'exposure'); n(4, 'shadow');
  if (a[5]) LIGHT.sky = '#' + a[5];
  if (a[6]) LIGHT.ground = '#' + a[6];
}
const highlight = params.get('destaque');
const reducedMotion = params.get('movimento') === 'reduzido' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fundo e cores da interface pelos tokens do app (bgCanvas, bgRaised, ink, hairline). */
const THEME = {
  escuro: { bg: '#0A0A0B', card: '#151518', ink: '#F5F5F4', ink2: '#A6A6AD', line: '#26262B' },
  claro: { bg: '#F5F5F4', card: '#FFFFFF', ink: '#0A0A0B', ink2: '#4E4E55', line: '#DEDEE2' },
} as const;

/** Preço "a partir de" por setor (demonstração; na fase 5 vem do SeatMapService pelo plano do torcedor). */
const FROM: Record<string, string> = {
  'oeste-inferior': 'R$ 50',
  'maracana-mais': 'R$ 206',
  'norte-inferior': 'R$ 30',
  'norte-superior-2': 'R$ 30',
  'norte-superior-5': 'R$ 30',
  'sul-inferior': 'R$ 30',
  'leste-inferior': 'R$ 45',
  'leste-superior': 'R$ 35',
};

/** Correção das maiúsculas da Anybody (CLAUDE.md): maiúscula em palavra com minúsculas × 1,163. */
function anybody(text: string) {
  return text
    .split(' ')
    .map((w) => (/[a-zà-ú]/.test(w) ? w.replace(/[A-ZÀ-Ú]/g, (c) => `<span class="cap">${c}</span>`) : w))
    .join(' ');
}

async function main() {
  const t = THEME[theme];
  const root = document.documentElement.style;
  root.background = t.bg;
  root.setProperty('--bg', t.bg);
  root.setProperty('--card', t.card);
  root.setProperty('--ink', t.ink);
  root.setProperty('--ink2', t.ink2);
  root.setProperty('--line', t.line);
  document.body.style.background = t.bg;

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const probe = document.createElement('canvas').getContext('webgl2');
  const quality = (params.get('q') as QualityName) ?? detectQuality(probe);
  const spec = (await fetch(`/assets/stadiums/${stadiumId}/seatmap/stadium.spec.json`).then((r) => r.json())) as StadiumSpec;
  // vizinhança (opcional; ?entorno=0 para ver sem)
  const surroundings =
    params.get('entorno') === '0'
      ? undefined
      : ((await fetch(`/assets/stadiums/${stadiumId}/seatmap/surroundings.json`)
          .then((r) => (r.ok ? r.json() : undefined))
          .catch(() => undefined)) as Surroundings | undefined);
  const matchDate = new Date(params.get('data') ?? '2026-12-05T16:00:00-03:00');

  // estado de venda de demonstração: fora da venda (cativas, imprensa, Leste Mais) e o visitante
  const visitor = new Set(spec.visitorPresets[spec.defaultVisitorPreset]?.sectorIds ?? []);
  const states: Record<string, SectorSaleState> = {};
  for (const s of spec.sectors) states[s.id] = !s.purchasable || visitor.has(s.id) ? 1 : 0;
  for (const id of (params.get('esgotado') ?? '').split(',').filter(Boolean)) states[id] = 2;

  const t0 = performance.now();
  const stage = new Stage({ canvas, quality, theme, matchDate });
  stage.load(spec, surroundings);
  const readyMs = Math.round(performance.now() - t0);

  const crumbs = document.getElementById('crumbs')!;
  const backBtn = document.getElementById('back') as HTMLButtonElement;
  const label = document.getElementById('label')!;
  const log: FromScene[] = [];
  /** Nome curto do setor no breadcrumb; quando dois setores têm o mesmo nome de ingresso, entra o nível. */
  const sectorName = (id?: string) => {
    const sec = spec.sectors.find((s) => s.id === id);
    if (!sec) return '';
    if (sec.kind === 'camarote') return sec.name.replace(/ \(.*\)$/, '').replace(/ e Tribuna/, '');
    const twins = spec.sectors.filter((s) => s.ticketName === sec.ticketName).length;
    return twins > 1 ? `${sec.ticketName} · nível ${sec.level}` : sec.ticketName;
  };
  const blockLabel = (id?: string) => spec.blocks.find((b) => b.id === id)?.label ?? '';
  let controller: SeatMapController;

  const renderCrumbs = (n: NavTarget) => {
    const parts: { text: string; to: NavTarget }[] = [{ text: spec.name, to: { level: 'estadio' } }];
    if (n.sectorId && n.level !== 'estadio') parts.push({ text: sectorName(n.sectorId), to: { level: 'setor', sectorId: n.sectorId } });
    if (n.blockId && n.level === 'bloco') parts.push({ text: `Bloco ${blockLabel(n.blockId)}`, to: n });
    crumbs.innerHTML = '';
    parts.forEach((p, i) => {
      if (i) crumbs.insertAdjacentHTML('beforeend', '<span class="sep">›</span>');
      const b = document.createElement('button');
      b.innerHTML = anybody(p.text);
      b.className = i === parts.length - 1 ? 'here' : '';
      b.dataset.level = p.to.level;
      b.onclick = () => i < parts.length - 1 && controller.goTo(p.to);
      crumbs.appendChild(b);
    });
    backBtn.hidden = n.level === 'estadio';
  };

  const showLabel = (html: string, x: number, y: number) => {
    label.innerHTML = `<div class="card">${html}</div><i class="dot"></i>`;
    label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    label.hidden = false;
    const card = label.querySelector<HTMLElement>('.card')!;
    const w = card.offsetWidth;
    const left = Math.min(Math.max(16, x - w / 2), window.innerWidth - 16 - w);
    card.style.left = `${Math.round(left - x)}px`;
  };

  const emit = (m: FromScene) => {
    log.push(m);
    if (m.type === 'levelChanged') {
      renderCrumbs(m.target);
      label.hidden = true;
    }
    if (m.type === 'longPressed') {
      const sector = spec.sectors.find((s) => s.id === m.sectorId)!;
      const st = states[m.sectorId] ?? 0;
      let html = '';
      if (m.kind === 'sector') {
        const rule = sector.kind === 'camarote' ? 'Camarote' : sector.seatingRule === 'assentoMarcado' ? 'Lugar marcado' : 'Lugar livre no setor';
        const detail = st === 2 ? 'Esgotado' : st === 1 ? 'Fora da venda' : FROM[m.sectorId] ? `${rule} · a partir de <b>${FROM[m.sectorId]}</b>` : rule;
        html = `<div class="name">${anybody(sector.ticketName)}</div><div class="detail">${detail}</div>`;
      } else if (m.kind === 'block') {
        const b = spec.blocks.find((x) => x.id === m.id)!;
        html = `<div class="name">Bloco ${b.label}</div><div class="detail">${sector.ticketName} · ${b.seats.toLocaleString('pt-BR')} lugares</div>`;
      } else {
        const bx = spec.boxes.find((x) => x.id === m.id)!;
        html = `<div class="name">${anybody(bx.label)}</div><div class="detail">${bx.capacity ? `${bx.capacity} lugares` : 'Sem venda'}</div>`;
      }
      showLabel(html, m.x, m.y);
    }
    if (m.type === 'longPressEnded') window.setTimeout(() => (label.hidden = true), 1600);
  };

  // ocupação demonstrativa da partida (na fase 5 vem do SeatMapService)
  const av = generateAvailability(spec, stage.layout!, {
    matchId: params.get('partida') ?? 'fla-x-pal-2026-12-05',
    scenario: (params.get('ocupacao') as Scenario) ?? 'normal',
    soldOut: Object.keys(states).filter((k) => states[k] === 2),
  });
  const ui = new DevUI(spec);
  let current: { kind: 'seat' | 'box'; id: string; sectorId: string; seats?: string[] } | null = null;
  const whenIdle = (fn: () => void) => {
    const tick = () => (controller.isMoving ? requestAnimationFrame(tick) : window.setTimeout(fn, 60));
    requestAnimationFrame(tick);
  };
  const seatById = (id: string) => {
    const b = spec.blocks.find((x) => x.id === id.slice(0, id.indexOf(':')))!;
    return stage.layout!.seats(b).find((x) => x.id === id)!;
  };
  const showSeatCard = (ids: string[]) => {
    const seats = ids.map(seatById);
    const sectorId = spec.blocks.find((b) => b.id === seats[0]!.blockId)!.sectorId;
    current = { kind: 'seat', id: ids[0]!, sectorId, seats: ids };
    const image = (controller.captureView('seat', ids[0]!)?.url ?? null);
    // upgrade: do Oeste Inferior para o Maracanã Mais, se houver lugares juntos lá
    const upgrade =
      sectorId === 'oeste-inferior' && bestSeats(spec, stage.layout!, av, 'maracana-mais', ids.length)
        ? { label: 'Maracanã Mais', extra: (PRICE['maracana-mais'] ?? 0) - (PRICE['oeste-inferior'] ?? 0) }
        : null;
    ui.showSeatCard({ seats, sectorId, image, upgrade });
  };
  const sectorViewImage = (sectorId: string) => {
    const pick = bestSeats(spec, stage.layout!, av, sectorId, 1);
    return pick ? (controller.captureView('seat', pick[0]!.id)?.url ?? null) : null;
  };
  const sheetFor = (n: NavTarget) =>
    ui.showSheet(n.level, n.sectorId, n.sectorId ? av.sectors[n.sectorId]?.free : undefined, n.level === 'setor' && n.sectorId && spec.sectors.find((x) => x.id === n.sectorId)?.seatingRule === 'setorLivre' ? sectorViewImage(n.sectorId) : null);

  ui.onQuantity = (q) => controller.setQuantity(q);
  ui.onAuto = () => {
    const sid = controller.state.sectorId;
    const pick = sid && bestSeats(spec, stage.layout!, av, sid, ui.quantity);
    if (!pick) return;
    controller.selectSeats(pick.map((x) => x.id));
    whenIdle(() => showSeatCard(pick.map((x) => x.id)));
  };
  ui.onUpgrade = () => {
    const pick = bestSeats(spec, stage.layout!, av, 'maracana-mais', current?.seats?.length ?? 1);
    if (!pick) return;
    controller.selectSeats(pick.map((x) => x.id));
    whenIdle(() => showSeatCard(pick.map((x) => x.id)));
  };
  ui.onOther = () => {
    controller.clearSelection();
    current = null;
    sheetFor(controller.state);
  };
  ui.onKeep = () => showLabel('<div class="name">Lugar guardado</div><div class="detail">Reserva e compra simulada na fase 5</div>', window.innerWidth / 2, 120);
  ui.onOpenView = () => {
    if (!current) return;
    controller.openSeatView('seat', current.id);
    ui.showFullView('Sua vista');
  };
  ui.onBoxView = () => {
    if (!current) return;
    controller.openSeatView('box', current.id);
    ui.showFullView('Vista do camarote', av.boxesSold[current.id] ? null : 'Escolher camarote');
  };
  ui.onCloseView = () => {
    controller.closeSeatView();
    ui.hideFullView();
    whenIdle(() => (current?.kind === 'box' ? ui.showBoxCard(current.id, !!av.boxesSold[current.id], (controller.captureView('box', current.id)?.url ?? null)) : current?.seats && showSeatCard(current.seats)));
  };

  const emitWithUI = (m: FromScene) => {
    if (m.type === 'labels') (window as unknown as { lastLabels: unknown }).lastLabels = m.items;
    emit(m);
    if (m.type === 'levelChanged') {
      current = null;
      ui.hideFullView();
      // a folha do nível não cobre um card que abriu logo depois (cadeira ou camarote tocado)
      whenIdle(() => !current && sheetFor(m.target));
    } else if (m.type === 'seatTapped') showSeatCard(m.seatIds);
    else if (m.type === 'seatUnavailableTapped') {
      showLabel('<div class="name">Ocupada</div><div class="detail">Toque numa cadeira livre</div>', m.x, m.y);
      window.setTimeout(() => (label.hidden = true), 1400);
    } else if (m.type === 'boxTapped' && controller.state.level === 'setor') {
      current = { kind: 'box', id: m.boxId, sectorId: m.sectorId };
      ui.showBoxCard(m.boxId, !!av.boxesSold[m.boxId], (controller.captureView('box', m.boxId)?.url ?? null));
    }
  };

  controller = new SeatMapController(stage, canvas, { emit: emitWithUI, reducedMotion, sectorStates: states, availability: av });
  (window as unknown as { ctl: SeatMapController }).ctl = controller;
  renderCrumbs({ level: 'estadio' });
  backBtn.onclick = () => controller.back();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Backspace') controller.back();
  });

  // destaque estático (prints da fase 2)
  if (highlight) {
    stage.setHighlight(highlight);
    const a = stage.sectorAnchor(highlight);
    const sector = spec.sectors.find((s) => s.id === highlight);
    if (a && sector) {
      const p = stage.project(a);
      const rule = sector.seatingRule === 'assentoMarcado' ? 'Lugar marcado' : 'Lugar livre no setor';
      showLabel(
        `<div class="name">${anybody(sector.ticketName)}</div><div class="detail">${rule}${FROM[highlight] ? ` · a partir de <b>${FROM[highlight]}</b>` : ''}</div>`,
        p.x,
        p.y
      );
    }
  }
  // ir direto a um nível: ?ir=oeste-inferior ou ?ir=oeste-inferior/104
  const ir = params.get('ir');
  if (ir) {
    const [sectorId, blockId] = ir.split('/');
    controller.goTo(blockId ? { level: 'bloco', sectorId, blockId } : { level: 'setor', sectorId }, false);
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
    controller.goTo(controller.state, false);
  });

  // ganchos para o roteiro de prints e vídeos (seatmap/tools/shots.ts)
  Object.assign(window, {
    stage,
    controller,
    sceneLog: log,
    /** Ponto de tela (px) de um setor ou bloco, para tocar nele. */
    screenOf(kind: 'setor' | 'bloco', id: string) {
      const a = kind === 'setor' ? stage.sectorAnchor(id) : stage.blockAnchor(id)?.point;
      return a ? stage.project(a) : null;
    },
    /** Se a câmera parou (fim de voo ou de gesto). */
    isIdle: () => !controller.isMoving,
    /** Ponto de tela de um camarote. */
    boxPoint(boxId: string) {
      const a = stage.parts?.structure.boxes.get(boxId);
      return a ? stage.project(a.position) : null;
    },
    /** Ponto de tela de uma cadeira livre (ou ocupada) perto do meio do bloco, para tocar nela. */
    seatPoint(blockId: string, state: 0 | 1) {
      const b = spec.blocks.find((x) => x.id === blockId)!;
      const seats = stage.layout!.seats(b);
      const st = av.blocks[blockId]!;
      const mid = seats[Math.floor(seats.length * 0.45)]!;
      let best = -1,
        bd = Infinity;
      seats.forEach((s, i) => {
        if (st[i] !== state || s.kind !== 'comum') return;
        const d = Math.abs(s.rowIndex - mid.rowIndex) * 3 + Math.abs(s.number - mid.number);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      const s = seats[best]!;
      return stage.project(new THREE.Vector3(s.v, s.h + 0.5, -s.u));
    },
  });

  // fps medido por 2 s girando a câmera (só quando pedido: ?fps)
  if (params.has('fps')) {
    let frames = 0;
    const start = performance.now();
    const target = new THREE.Vector3();
    controller.controls.getTarget(target);
    controller.controls.enabled = false;
    const spin = () => {
      frames++;
      stage.camera.position.sub(target).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6 / 120).add(target);
      stage.camera.lookAt(target);
      stage.renderNow(true);
      if (performance.now() - start < 2000) requestAnimationFrame(spin);
      else {
        const fps = Math.round((frames * 1000) / (performance.now() - start));
        const st = stage.stats;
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
  requestAnimationFrame(() => requestAnimationFrame(() => (document.body.dataset.ready = '1')));
}

main().catch((e) => {
  console.error(e);
  document.body.dataset.ready = 'erro';
  document.getElementById('perf')!.textContent = String(e);
});
