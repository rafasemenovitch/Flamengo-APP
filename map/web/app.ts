/**
 * Entrada do mapa dentro da WebView do app (bundle gerado por map/tools/build-webview.ts).
 * As fontes do app chegam embutidas como data URI em `window.__FONTS`; dados e estilos
 * chegam do app pela mensagem `init`.
 *
 * O mesmo HTML serve ao Modo Maracanã (padrão) e ao mapa de compra (`window.__MODE = 'compra'`,
 * marcado pela tela de compra antes de a página carregar): um motor só no app, cada tela com a
 * sua ponte e o seu estilo.
 */
import { createBridge } from './bridge';
import { createCompraBridge } from './compra/bridge';

declare global {
  interface Window {
    __FONTS?: Record<string, string>;
    __MODE?: string;
  }
}

const options = {
  container: document.getElementById('map')!,
  fontSrc: (file: string) => window.__FONTS?.[file] ?? '',
};
if (window.__MODE === 'compra') createCompraBridge(options);
else createBridge(options);
