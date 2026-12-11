/**
 * Ponte do mapa de compra: recebe as mensagens da tela de compra (protocolo do mapa de compra,
 * seatmap/web/protocol.ts) e responde do mesmo jeito que a cena 3D respondia. A vista do lugar
 * (foto e "olhar em volta") é da cena 3D, carregada à parte quando pedida: aqui `captureView`
 * responde sem imagem.
 */
import type { FromScene, ToScene } from '../../../seatmap/web/protocol';
import { loadMapFonts } from '../fonts';
import { CompraMap } from './compraMap';

export function createCompraBridge(opts: { container: HTMLElement; fontSrc: (file: string) => string }) {
  const emit = (msg: FromScene) => {
    const raw = JSON.stringify(msg);
    const w = window as Window & { ReactNativeWebView?: { postMessage: (m: string) => void } };
    if (w.ReactNativeWebView) w.ReactNativeWebView.postMessage(raw);
    else if (window.parent !== window) window.parent.postMessage(raw, '*');
  };
  let cm: CompraMap | null = null;
  const pending: ToScene[] = [];

  const run = (msg: ToScene) => {
    if (!cm) return void pending.push(msg);
    switch (msg.type) {
      case 'setTheme':
        return cm.setTheme(msg.theme === 'claro' ? 'light' : 'dark');
      case 'setSectorStates':
        return cm.setSectorStates(msg.states);
      case 'setOccupancy':
        return cm.setOccupancy(msg.occupancy, msg.sectorStates);
      case 'setQuantity':
        return cm.setQuantity(msg.quantity);
      case 'setInsets':
        return cm.setInsets(msg.top, msg.bottom);
      case 'setReducedMotion':
        return cm.setReducedMotion(msg.on);
      case 'goTo':
        return cm.goTo(msg.target, msg.animate ?? true);
      case 'back':
        return void cm.back();
      case 'selectSeats':
      case 'highlightTicket':
        return cm.selectSeats(msg.seatIds);
      case 'clearSelection':
        return cm.clearSelection();
      case 'selectBox':
        return cm.selectBox(msg.boxId);
      case 'captureView':
        return emit({ type: 'viewCaptured', requestId: msg.requestId, imageDataUrl: null });
      default:
        return;
    }
  };

  const handle = (msg: ToScene) => {
    if (msg.type !== 'init') return run(msg);
    if (!msg.map) return emit({ type: 'error', message: 'mapa de compra sem dados do estádio' });
    const init = msg.map;
    void loadMapFonts(opts.fontSrc).then(() => {
      try {
        cm = new CompraMap({
          container: opts.container,
          spec: msg.spec,
          init,
          theme: msg.theme === 'claro' ? 'light' : 'dark',
          sectorStates: msg.sectorStates,
          occupancy: msg.occupancy,
          reducedMotion: msg.reducedMotion,
          emit: (m) => {
            emit(m);
            if (m.type === 'ready') pending.splice(0).forEach(run);
          },
        });
      } catch (e) {
        emit({ type: 'error', message: String((e as Error)?.message ?? e) });
      }
    });
  };

  const onMessage = (e: Event) => {
    const raw = (e as MessageEvent).data;
    if (typeof raw !== 'string') return;
    try {
      handle(JSON.parse(raw) as ToScene);
    } catch (err) {
      emit({ type: 'error', message: String((err as Error)?.message ?? err) });
    }
  };
  window.addEventListener('message', onMessage);
  document.addEventListener('message', onMessage);
  window.addEventListener('resize', () => cm?.resize());
  emit({ type: 'loaded' });
}
