/**
 * Perfis de qualidade. "alto": sombra de 2048, oclusão de tela (GTAO) e MSAA, pixel ratio até 2.
 * "baixo": sem pós-processamento, sombra de 1024, pixel ratio 1,5. A sombra é assada uma vez; 4096
 * custava ~64 MB de memória de vídeo, demais para a WebView de um celular.
 *
 * Os dois perfis ainda se ajustam no aparelho: se a câmera anda abaixo de ~28 quadros por segundo,
 * a resolução desce em passos até 1× (e, no alto, a oclusão sai). Ver Stage.degrade.
 */
export type QualityName = 'alto' | 'baixo';

export interface Quality {
  name: QualityName;
  pixelRatio: number;
  shadowMapSize: number;
  post: boolean;
  msaa: number;
  /** Passo angular (graus) das malhas da bacia e da cobertura. */
  angularStep: number;
  /** Árvores extras espalhadas nas áreas verdes. */
  treeDensity: number;
}

export const QUALITY: Record<QualityName, Omit<Quality, 'pixelRatio'> & { maxPixelRatio: number }> = {
  alto: { name: 'alto', maxPixelRatio: 2, shadowMapSize: 2048, post: true, msaa: 4, angularStep: 0.75, treeDensity: 1 },
  baixo: { name: 'baixo', maxPixelRatio: 1.5, shadowMapSize: 1024, post: false, msaa: 0, angularStep: 1.25, treeDensity: 0.45 },
};

export function resolveQuality(name: QualityName, devicePixelRatio = window.devicePixelRatio || 1): Quality {
  const q = QUALITY[name];
  return { ...q, pixelRatio: Math.min(q.maxPixelRatio, devicePixelRatio) };
}

/** Escolha inicial pelo aparelho: GPU, memória e plataforma. */
export function detectQuality(gl?: WebGL2RenderingContext | WebGLRenderingContext | null): QualityName {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
  const android = /Android/.test(ua);
  let gpu = '';
  try {
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch {
    /* sem a extensão */
  }
  if (ios) return 'alto';
  if (android) {
    if ((nav.deviceMemory ?? 4) < 6) return 'baixo';
    if (/Mali-G(5|6|7)\d|Adreno \(TM\) [1-6]\d\d|PowerVR/i.test(gpu)) return 'baixo';
    return 'alto';
  }
  return 'alto';
}
