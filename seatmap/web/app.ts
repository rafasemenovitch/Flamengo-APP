/**
 * Entrada da cena dentro da WebView do app (e do iframe na versão web). Recebe as mensagens do app
 * (`ToScene`), monta o palco e o controlador e devolve os avisos (`FromScene`).
 *
 * No app: as mensagens chegam por `postMessage` (iOS: window; Android: document) e voltam por
 * `window.ReactNativeWebView.postMessage`. Na versão web do app, a cena roda num iframe e fala com a
 * janela-mãe.
 */
import { StadiumLayout } from '../../src/services/seatmap/layout';
import { applyTaken, generateAvailability } from '../../src/services/seatmap/occupancy';
import { SeatMapController } from './controller';
import type { FromScene, ToScene } from './protocol';
import { detectQuality } from './quality';
import { Stage } from './stage';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (msg: string) => void };
  }
}

const emit = (msg: FromScene) => {
  const raw = JSON.stringify(msg);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(raw);
  else if (window.parent !== window) window.parent.postMessage(raw, '*');
};

let stage: Stage | null = null;
let controller: SeatMapController | null = null;
let layout: StadiumLayout | null = null;
const pending: ToScene[] = [];

function init(msg: Extract<ToScene, { type: 'init' }>) {
  const t0 = performance.now();
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const probe = document.createElement('canvas').getContext('webgl2');
  stage = new Stage({
    canvas,
    quality: msg.quality ?? detectQuality(probe),
    theme: msg.theme,
    matchDate: new Date(msg.matchDate),
  });
  stage.load(msg.spec, msg.surroundings);
  layout = stage.layout!;
  const availability = applyTaken(msg.spec, layout, generateAvailability(msg.spec, layout, msg.occupancy), msg.occupancy.taken ?? []);
  controller = new SeatMapController(stage, canvas, {
    emit,
    reducedMotion: msg.reducedMotion,
    sectorStates: msg.sectorStates,
    availability,
  });
  emit({ type: 'ready', ms: Math.round(performance.now() - t0) });
  for (const m of pending.splice(0)) handle(m);
}

function handle(msg: ToScene) {
  if (msg.type === 'init') return init(msg);
  if (!stage || !controller) return void pending.push(msg);
  switch (msg.type) {
    case 'setSectorStates':
      return controller.setSectorStates(msg.states);
    case 'setOccupancy':
      controller.setSectorStates(msg.sectorStates);
      return controller.setAvailability(applyTaken(stage.spec!, layout!, generateAvailability(stage.spec!, layout!, msg.occupancy), msg.occupancy.taken ?? []));
    case 'setTheme':
      return stage.setTheme(msg.theme);
    case 'setQuality':
      return; // troca de perfil recarrega a página (o app remonta a WebView)
    case 'setInsets':
      return controller.setInsets(msg.top, msg.bottom);
    case 'setReducedMotion':
      return controller.setReducedMotion(msg.on);
    case 'goTo':
      return controller.goTo(msg.target, msg.animate ?? true);
    case 'back':
      return void controller.back();
    case 'highlight':
      return stage.setHighlight(msg.sectorId);
    case 'setQuantity':
      return controller.setQuantity(msg.quantity);
    case 'selectSeats':
    case 'highlightTicket':
      return controller.selectSeats(msg.seatIds);
    case 'clearSelection':
      return controller.clearSelection();
    case 'selectBox':
      return controller.selectBox(msg.boxId);
    case 'openSeatView':
      if (msg.seatId) controller.openSeatView('seat', msg.seatId, msg.animate ?? true);
      else if (msg.boxId) controller.openSeatView('box', msg.boxId, msg.animate ?? true);
      return;
    case 'closeSeatView':
      return controller.closeSeatView();
    case 'captureView': {
      const shot = msg.seatId ? controller.captureView('seat', msg.seatId) : msg.boxId ? controller.captureView('box', msg.boxId) : null;
      return emit({ type: 'viewCaptured', requestId: msg.requestId, imageDataUrl: shot?.url ?? null, marks: shot?.marks ?? [] });
    }
  }
}

function onRaw(data: unknown) {
  if (typeof data !== 'string') return;
  try {
    handle(JSON.parse(data) as ToScene);
  } catch (e) {
    emit({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

window.addEventListener('message', (e) => onRaw(e.data));
document.addEventListener('message', (e) => onRaw((e as MessageEvent).data));
window.addEventListener('resize', () => {
  stage?.resize();
  if (controller) controller.goTo(controller.state, false);
});
window.addEventListener('error', (e) => emit({ type: 'error', message: e.message }));
// o sistema derrubou o contexto 3D (memória, aplicativo em segundo plano): o app oferece recarregar
document.getElementById('scene')?.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  emit({ type: 'error', message: 'contexto 3D perdido' });
});
emit({ type: 'loaded' });
