import { forwardRef, useImperativeHandle, useRef, type ComponentType, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

import mapHtml from '../../../map/build/mapHtml';
import seatMapHtml from '../../../seatmap/build/seatMapHtml';
import type { FromScene, ToScene } from '../../../seatmap/web/protocol';

/**
 * O mapa de compra é o mesmo HTML do Modo Maracanã (um motor só no app), marcado como "compra"
 * antes de carregar: a página escolhe a ponte e o estilo da compra. A cena 3D (`engine="3d"`) fica
 * para a vista do lugar.
 */
const compraHtml = mapHtml.replace('<head>', '<head><script>window.__MODE="compra"</script>');

export interface SeatMapHandle {
  send: (msg: ToScene) => void;
}

type WebViewInstance = { postMessage: (data: string) => void };
/** Os tipos publicados do react-native-webview 14 não fecham com o React 19; só o que usamos. */
const WebView = RNWebView as unknown as ComponentType<
  Record<string, unknown> & {
    ref?: Ref<WebViewInstance>;
    style?: StyleProp<ViewStyle>;
    containerStyle?: StyleProp<ViewStyle>;
    onMessage?: (e: { nativeEvent: { data: string } }) => void;
  }
>;

/**
 * A cena do mapa de compra (three.js) numa WebView. Roda no Expo Go: o HTML vem embutido no app
 * (seatmap/build/seatMapHtml.js) e os dados chegam pela mensagem `init`. Fundo transparente: a cor
 * é a do tema, pintada por trás.
 */
export const SeatMapView = forwardRef<SeatMapHandle, { onMessage: (msg: FromScene) => void; background: string; engine?: 'mapa' | '3d' }>(function SeatMapView(
  { onMessage, background, engine = 'mapa' },
  ref
) {
  const web = useRef<WebViewInstance>(null);
  useImperativeHandle(ref, () => ({ send: (msg) => web.current?.postMessage(JSON.stringify(msg)) }));
  return (
    <WebView
      ref={web}
      source={{ html: engine === '3d' ? seatMapHtml : compraHtml, baseUrl: 'https://localhost/' }}
      originWhitelist={['*']}
      onMessage={(e) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data) as FromScene);
        } catch {
          /* mensagem que não é da cena */
        }
      }}
      style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
      containerStyle={{ backgroundColor: background }}
      // a cena trata os próprios gestos (giro, pinça, arraste)
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setBuiltInZoomControls={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      javaScriptEnabled
      allowsInlineMediaPlayback
      // sem isso o iOS demora a entregar o toque (espera o toque duplo do sistema)
      decelerationRate="normal"
      accessibilityLabel="Mapa 3D do estádio. Todos os setores e lugares estão também em Escolher pela lista."
    />
  );
});
