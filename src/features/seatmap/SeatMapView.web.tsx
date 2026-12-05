import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import seatMapHtml from '../../../seatmap/build/seatMapHtml';
import type { FromScene, ToScene } from '../../../seatmap/web/protocol';
import type { SeatMapHandle } from './SeatMapView';

export type { SeatMapHandle } from './SeatMapView';

/** Versão web (verificação visual): o mesmo HTML num iframe, com a mesma troca de mensagens. */
export const SeatMapView = forwardRef<SeatMapHandle, { onMessage: (msg: FromScene) => void; background: string }>(function SeatMapView(
  { onMessage, background },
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
    srcDoc: seatMapHtml,
    title: 'Mapa 3D do estádio',
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, background },
  });
});
