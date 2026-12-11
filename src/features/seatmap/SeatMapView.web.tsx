import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import mapHtml from '../../../map/build/mapHtml';
import seatMapHtml from '../../../seatmap/build/seatMapHtml';
import type { FromScene, ToScene } from '../../../seatmap/web/protocol';
import type { SeatMapHandle } from './SeatMapView';

/**
 * O mapa de compra é o mesmo HTML do Modo Maracanã (um motor só no app), marcado como "compra"
 * antes de carregar: a página escolhe a ponte e o estilo da compra. A cena 3D (`engine="3d"`) fica
 * para a vista do lugar.
 */
const compraHtml = mapHtml.replace('<head>', '<head><script>window.__MODE="compra"</script>');

export type { SeatMapHandle } from './SeatMapView';

/** Versão web (verificação visual): o mesmo HTML num iframe, com a mesma troca de mensagens. */
export const SeatMapView = forwardRef<SeatMapHandle, { onMessage: (msg: FromScene) => void; background: string; engine?: 'mapa' | '3d' }>(function SeatMapView(
  { onMessage, background, engine = 'mapa' },
  ref
) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const handler = useRef(onMessage);
  handler.current = onMessage;
  useImperativeHandle(ref, () => ({
    send: (msg: ToScene) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), '*'),
  }));
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      try {
        handler.current(JSON.parse(e.data) as FromScene);
      } catch {
        /* outra mensagem */
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  return createElement('iframe', {
    ref: frame,
    srcDoc: engine === '3d' ? seatMapHtml : compraHtml,
    title: 'Mapa 3D do estádio',
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, background },
  });
});
