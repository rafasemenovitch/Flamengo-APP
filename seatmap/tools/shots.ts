/**
 * Prints (e, a partir da fase 3, vídeos) das páginas de seatmap/dev/ com Playwright e o
 * Chrome instalado na máquina. Celular: 390 × 844, escala 3, toque ligado.
 *
 * Uso: npx tsx seatmap/tools/shots.ts <fase> [filtro]
 * Saída: docs/seatmap/screens/fase-<fase>/
 * Chrome: CHROME_PATH=/caminho/do/chrome se não estiver no lugar padrão.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from 'playwright-core';

import { serve } from './serve';

const ROOT = path.resolve(__dirname, '../..');
const PORT = 8791;
const CHROME =
  process.env.CHROME_PATH ??
  ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) =>
    fs.existsSync(p)
  );

/**
 * Passos com o dedo (eventos de toque de verdade, não chamadas diretas): `tap`, `longpress` e
 * `drag` em setor ou bloco ('setor:oeste-inferior', 'bloco:102'), toque no breadcrumb, espera
 * a câmera parar e prints no meio do caminho.
 */
type Step =
  | { tap: string }
  | { longpress: string }
  | { drag: [number, number] }
  /** Pinça com dois dedos em volta de (x, y): `scale` > 1 aproxima, < 1 afasta. Alvo opcional: 'setor:id'/'bloco:id'. */
  | { pinch: { at?: string; x?: number; y?: number; scale: number; ms?: number } }
  /** Dois dedos arrastando juntos na vertical (inclina a vista) ou na horizontal (gira). */
  | { tilt: [number, number] }
  | { crumb: 'estadio' | 'setor' }
  /** Cadeira livre (`bloco:0`) ou ocupada (`bloco:1`) perto do meio do bloco. */
  | { seat: string }
  | { box: string }
  | { click: string }
  | { wait: number }
  | 'idle'
  | { shot: string };

type Shot = {
  name: string;
  url: string;
  /** Página de documento (largura de computador, página inteira) em vez de celular. */
  desktop?: boolean;
  steps?: Step[];
  /** Grava vídeo (.webm) do roteiro. */
  video?: boolean;
};

const S = (q: string) => `seatmap/dev/index.html?sempainel&q=alto&${q}`;

const PHASES: Record<string, Shot[]> = {
  '1': [
    { name: '01-planta-maracana', url: 'seatmap/dev/report.html?stadium=maracana', desktop: true },
    { name: '02-planta-maracana-bloco-104', url: 'seatmap/dev/report.html?stadium=maracana&block=104', desktop: true },
    { name: '03-planta-teste', url: 'seatmap/dev/report.html?stadium=_teste', desktop: true },
  ],
  '2': [
    { name: '01-aerea-dia', url: 'seatmap/dev/index.html?luz=dia&tema=escuro&q=alto&sempainel' },
    { name: '02-aerea-noite', url: 'seatmap/dev/index.html?luz=noite&tema=escuro&q=alto&sempainel' },
    { name: '03-aerea-setor-destacado', url: 'seatmap/dev/index.html?luz=dia&tema=escuro&q=alto&destaque=oeste-inferior&sempainel' },
    { name: '04-tema-claro', url: 'seatmap/dev/index.html?luz=dia&tema=claro&q=alto&destaque=oeste-inferior&sempainel' },
    { name: '05-tema-escuro', url: 'seatmap/dev/index.html?luz=noite&tema=escuro&q=alto&destaque=oeste-inferior&sempainel' },
    { name: '06-interior-perto-dia', url: 'seatmap/dev/index.html?luz=dia&tema=escuro&q=alto&cam=perto&sempainel' },
    { name: '07-interior-perto-noite', url: 'seatmap/dev/index.html?luz=noite&tema=escuro&q=alto&cam=perto&sempainel' },
    { name: '08-aerea-dia-baixo', url: 'seatmap/dev/index.html?luz=dia&tema=escuro&q=baixo&sempainel' },
    { name: '09-desempenho-alto', url: 'seatmap/dev/index.html?luz=dia&q=alto&fps' },
    { name: '10-desempenho-baixo', url: 'seatmap/dev/index.html?luz=dia&q=baixo&fps' },
    { name: '11-teste-aerea', url: 'seatmap/dev/index.html?stadium=_teste&luz=dia&tema=escuro&q=alto&sempainel' },
  ],
  '3': [
    { name: '01-estadio', url: S('luz=dia') },
    { name: '02-setor-marcado', url: S('luz=dia'), steps: [{ tap: 'setor:oeste-inferior' }, 'idle'] },
    { name: '03-bloco', url: S('luz=dia'), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { tap: 'bloco:102' }, 'idle'] },
    { name: '04-setor-livre', url: S('luz=dia'), steps: [{ tap: 'setor:norte-inferior' }, 'idle'] },
    { name: '05-toque-longo-estadio', url: S('luz=dia'), steps: [{ longpress: 'setor:leste-superior' }] },
    { name: '06-toque-longo-bloco', url: S('luz=dia'), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { longpress: 'bloco:102' }] },
    { name: '07-camarotes', url: S('luz=dia'), steps: [{ tap: 'setor:camarotes-oeste-2' }, 'idle'] },
    { name: '08-giro-no-estadio', url: S('luz=dia'), steps: [{ drag: [150, -40] }, 'idle', { wait: 400 }] },
    { name: '09-setor-noite', url: S('luz=noite'), steps: [{ tap: 'setor:leste-inferior' }, 'idle'] },
    { name: '10-setor-esgotado', url: S('luz=dia&esgotado=sul-inferior'), steps: [{ longpress: 'setor:sul-inferior' }] },
    { name: '11-tema-claro-bloco', url: S('luz=dia&tema=claro'), steps: [{ tap: 'setor:maracana-mais' }, 'idle', { tap: 'bloco:104' }, 'idle'] },
    {
      name: 'video-voos',
      url: S('luz=dia'),
      video: true,
      steps: [
        { wait: 900 },
        { tap: 'setor:oeste-inferior' },
        'idle',
        { wait: 700 },
        { tap: 'bloco:102' },
        'idle',
        { wait: 700 },
        { crumb: 'setor' },
        'idle',
        { wait: 500 },
        { crumb: 'estadio' },
        'idle',
        { wait: 600 },
        { tap: 'setor:camarotes-oeste-2' },
        'idle',
        { wait: 700 },
        { crumb: 'estadio' },
        'idle',
        { wait: 500 },
        { longpress: 'setor:norte-inferior' },
        { wait: 1200 },
      ],
    },
    {
      name: 'video-reduzir-movimento',
      url: S('luz=dia&movimento=reduzido'),
      video: true,
      steps: [{ wait: 700 }, { tap: 'setor:oeste-inferior' }, 'idle', { wait: 600 }, { tap: 'bloco:102' }, 'idle', { wait: 600 }, { crumb: 'estadio' }, 'idle', { wait: 800 }],
    },
    {
      name: 'video-noite',
      url: S('luz=noite'),
      video: true,
      steps: [{ wait: 800 }, { tap: 'setor:leste-superior' }, 'idle', { wait: 700 }, { crumb: 'estadio' }, 'idle', { wait: 500 }, { tap: 'setor:maracana-mais' }, 'idle', { wait: 600 }, { tap: 'bloco:104' }, 'idle', { wait: 900 }],
    },
  ],
  // Segunda rodada de ajustes (docs/seatmap/AJUSTES.md)
  ajustes2: [
    { name: '01-estadio-de-cima', url: S('') },
    { name: '02-setor-blocos', url: S(''), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { wait: 300 }] },
    { name: '03-zoom-continuo-1', url: S(''), steps: [{ drag: [-150, 0] }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { wait: 300 }] },
    { name: '04-zoom-continuo-2', url: S(''), steps: [{ drag: [-150, 0] }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { wait: 300 }] },
    { name: '05-zoom-continuo-3', url: S(''), steps: [{ drag: [-150, 0] }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { wait: 900 }] },
    { name: '05b-zoom-continuo-4', url: S(''), steps: [{ drag: [-150, 0] }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { pinch: { x: 195, y: 400, scale: 2.6 } }, 'idle', { wait: 900 }] },
    { name: '06-um-dedo-arrasta', url: S(''), steps: [{ drag: [0, -180] }, 'idle', { wait: 300 }] },
    { name: '07-tema-claro', url: S('tema=claro') },
    { name: '08-perspectiva', url: S(''), steps: [{ tilt: [0, -170] }, 'idle', { wait: 300 }] },
    { name: '09-perspectiva-baixa', url: S(''), steps: [{ tilt: [0, -170] }, 'idle', { tilt: [0, -120] }, 'idle', { wait: 300 }] },
    { name: '10-perspectiva-girada', url: S(''), steps: [{ tilt: [0, -170] }, 'idle', { tilt: [0, -100] }, 'idle', { tilt: [160, 0] }, 'idle', { wait: 300 }] },
  ],
  // Ajustes pedidos depois da fase 5 (docs/seatmap/AJUSTES.md)
  ajustes: [
    { name: '01-estadio', url: S('') },
    { name: '02-bloco-chegada', url: S(''), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { tap: 'bloco:102' }, 'idle', { wait: 900 }] },
    { name: '03-bloco-pinca-perto', url: S(''), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { tap: 'bloco:102' }, 'idle', { wait: 900 }, { pinch: { x: 195, y: 330, scale: 2.6 } }, 'idle', { wait: 300 }] },
    { name: '04-pinca-estadio-setor', url: S(''), steps: [{ pinch: { at: 'setor:oeste-inferior', scale: 2.2 } }, 'idle', { wait: 300 }] },
    { name: '05-pinca-setor-bloco', url: S(''), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { pinch: { at: 'bloco:102', scale: 2.4 } }, 'idle', { wait: 900 }] },
    { name: '06-pinca-volta', url: S(''), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { pinch: { scale: 0.4 } }, 'idle', { wait: 300 }] },
    { name: '07-tema-claro', url: S('tema=claro') },
    { name: '08-vista-do-lugar', url: S(''), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { tap: 'bloco:102' }, 'idle', { wait: 900 }, { seat: '102:0' }, { wait: 400 }, { click: '#shot' }, 'idle', { wait: 500 }] },
    { name: '09-sem-entorno-antes', url: S('entorno=0') },
    {
      name: 'video-pinca',
      url: S(''),
      video: true,
      steps: [
        { wait: 800 },
        { pinch: { at: 'setor:oeste-inferior', scale: 2.2, ms: 900 } },
        'idle',
        { wait: 600 },
        { pinch: { at: 'bloco:102', scale: 2.4, ms: 900 } },
        'idle',
        { wait: 900 },
        { pinch: { x: 195, y: 330, scale: 2.6, ms: 900 } },
        'idle',
        { wait: 700 },
        { pinch: { scale: 0.3, ms: 900 } },
        'idle',
        { wait: 600 },
        { pinch: { scale: 0.35, ms: 900 } },
        'idle',
        { wait: 600 },
        { pinch: { scale: 0.35, ms: 900 } },
        'idle',
        { wait: 900 },
      ],
    },
  ],
  '4': (() => {
    const toBlock: Step[] = [{ tap: 'setor:oeste-inferior' }, 'idle', { tap: 'bloco:102' }, 'idle', { wait: 900 }];
    return [
      { name: '01-bloco-cadeiras', url: S('luz=dia'), steps: toBlock },
      { name: '02-cadeira-card', url: S('luz=dia'), steps: [...toBlock, { seat: '102:0' }, { wait: 500 }] },
      { name: '03-quatro-juntos', url: S('luz=dia'), steps: [...toBlock, { click: '#sheet [data-q="1"]' }, { click: '#sheet [data-q="1"]' }, { click: '#sheet [data-q="1"]' }, { seat: '102:0' }, { wait: 500 }] },
      { name: '04-ocupada', url: S('luz=dia&esgotado=oeste-inferior&ir=oeste-inferior/102'), steps: [{ wait: 1600 }, { seat: '102:1' }, { wait: 200 }] },
      { name: '05-escolher-para-mim', url: S('luz=dia'), steps: [{ tap: 'setor:oeste-inferior' }, 'idle', { wait: 400 }, { click: '#auto' }, 'idle', { wait: 1200 }] },
      { name: '06-vista-tela-cheia', url: S('luz=dia'), steps: [...toBlock, { seat: '102:0' }, { wait: 400 }, { click: '#shot' }, 'idle', { wait: 500 }] },
      { name: '07-upgrade', url: S('luz=dia'), steps: [...toBlock, { seat: '102:0' }, { wait: 400 }, { click: '#upgrade' }, 'idle', { wait: 1300 }] },
      { name: '08-camarote-card', url: S('luz=dia'), steps: [{ tap: 'setor:camarotes-oeste-2' }, 'idle', { box: 'cam-2-220' }, { wait: 400 }] },
      { name: '09-camarote-vista', url: S('luz=dia'), steps: [{ tap: 'setor:camarotes-oeste-2' }, 'idle', { box: 'cam-2-220' }, { wait: 400 }, { click: '#boxview' }, 'idle', { wait: 500 }] },
      { name: '10-setor-livre-vista', url: S('luz=dia'), steps: [{ tap: 'setor:norte-inferior' }, 'idle', { wait: 600 }] },
      { name: '11-noite-card', url: S('luz=noite'), steps: [...toBlock, { seat: '102:0' }, { wait: 500 }] },
      { name: '12-tema-claro-card', url: S('luz=dia&tema=claro'), steps: [...toBlock, { seat: '102:0' }, { wait: 500 }] },
      {
        name: 'video-cadeiras',
        url: S('luz=dia'),
        video: true,
        steps: [{ wait: 700 }, ...toBlock, { seat: '102:0' }, { wait: 1400 }, { click: '#shot' }, 'idle', { wait: 500 }, { drag: [-120, 20] }, { wait: 900 }, { click: '#fother' }, 'idle', { wait: 900 }, { click: '#upgrade' }, 'idle', { wait: 1800 }],
      },
      {
        name: 'video-camarote',
        url: S('luz=dia'),
        video: true,
        steps: [{ wait: 700 }, { tap: 'setor:camarotes-oeste-2' }, 'idle', { wait: 500 }, { box: 'cam-2-220' }, { wait: 1300 }, { click: '#boxview' }, 'idle', { wait: 1500 }],
      },
    ] as Shot[];
  })(),
};

async function runSteps(page: Page, steps: Step[], out: string) {
  const cdp = await page.context().newCDPSession(page);
  const point = async (ref: string) => {
    const [kind, id] = ref.split(':') as ['setor' | 'bloco', string];
    const p = await page.evaluate(([k, i]) => (window as any).screenOf(k, i), [kind, id] as const);
    if (!p) throw new Error(`sem ponto para ${ref}`);
    return p as { x: number; y: number };
  };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  for (const st of steps) {
    if (st === 'idle') {
      await page.waitForTimeout(120);
      await page.waitForFunction(() => (window as any).isIdle(), null, { timeout: 8000 });
      await page.waitForTimeout(260);
    } else if ('tap' in st) {
      const p = await point(st.tap);
      await touch('touchStart', p.x, p.y);
      await page.waitForTimeout(70);
      await touch('touchEnd', p.x, p.y);
    } else if ('longpress' in st) {
      const p = await point(st.longpress);
      await touch('touchStart', p.x, p.y);
      await page.waitForTimeout(650);
      await touch('touchEnd', p.x, p.y);
      await page.waitForTimeout(120);
    } else if ('drag' in st) {
      const [dx, dy] = st.drag;
      const x0 = 195,
        y0 = 560;
      await touch('touchStart', x0, y0);
      for (let i = 1; i <= 16; i++) {
        await page.waitForTimeout(16);
        await touch('touchMove', x0 + (dx * i) / 16, y0 + (dy * i) / 16);
      }
      await touch('touchEnd', x0 + dx, y0 + dy);
    } else if ('tilt' in st) {
      const [dx, dy] = st.tilt;
      const pts = (k: number) => [
        { x: 150 + dx * k, y: 420 + dy * k, id: 0 },
        { x: 240 + dx * k, y: 420 + dy * k, id: 1 },
      ];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) });
      for (let i = 1; i <= 30; i++) {
        await page.waitForTimeout(16);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(i / 30) });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else if ('pinch' in st) {
      const { scale, ms = 700 } = st.pinch;
      const c = st.pinch.at ? await point(st.pinch.at) : { x: st.pinch.x ?? 195, y: st.pinch.y ?? 420 };
      const r0 = scale > 1 ? 40 : 140,
        r1 = r0 * scale;
      // os dois dedos dentro da tela
      const m = Math.max(r0, r1) + 12;
      c.x = Math.min(Math.max(c.x, m), 390 - m);
      const steps = Math.max(8, Math.round(ms / 16));
      const pts = (r: number) => [
        { x: c.x - r, y: c.y, id: 0 },
        { x: c.x + r, y: c.y, id: 1 },
      ];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(r0) });
      for (let i = 1; i <= steps; i++) {
        await page.waitForTimeout(16);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(r0 + ((r1 - r0) * i) / steps) });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else if ('seat' in st || 'box' in st) {
      const p = (await page.evaluate(
        ([kind, ref]) => {
          const w = window as any;
          if (kind === 'box') return w.boxPoint(ref);
          const [b, state] = ref.split(':');
          return w.seatPoint(b, Number(state));
        },
        ['seat' in st ? 'seat' : 'box', 'seat' in st ? st.seat : st.box] as const
      )) as { x: number; y: number } | null;
      if (!p) throw new Error('sem ponto');
      await touch('touchStart', p.x, p.y);
      await page.waitForTimeout(70);
      await touch('touchEnd', p.x, p.y);
      await page.waitForTimeout(250);
    } else if ('click' in st) {
      await page.click(st.click);
      await page.waitForTimeout(120);
    } else if ('crumb' in st) {
      await page.click(`#crumbs button[data-level=${st.crumb}]`);
    } else if ('wait' in st) {
      await page.waitForTimeout(st.wait);
    } else if ('shot' in st) {
      await page.screenshot({ path: path.join(out, `${st.shot}.jpg`), type: 'jpeg', quality: 88 });
    }
  }
}

async function main() {
  const phase = process.argv[2] ?? '1';
  const filter = process.argv[3];
  const shots = (PHASES[phase] ?? []).filter((s) => !filter || s.name.includes(filter));
  if (!shots.length) throw new Error(`fase sem prints: ${phase}`);
  if (!CHROME) throw new Error('Chrome não encontrado (defina CHROME_PATH)');
  const out = path.join(ROOT, 'docs/seatmap/screens', `fase-${phase}`);
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(PORT);
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=metal', '--enable-gpu'] });
  try {
    for (const s of shots) {
      const tmpVideo = path.join(out, '.video');
      const ctx = await browser.newContext(
        s.desktop
          ? { viewport: { width: 1840, height: 1200 }, deviceScaleFactor: 1.5 }
          : {
              viewport: { width: 390, height: 844 },
              deviceScaleFactor: s.video ? 2 : 3,
              hasTouch: true,
              isMobile: true,
              ...(s.video ? { recordVideo: { dir: tmpVideo, size: { width: 390, height: 844 } } } : {}),
            }
      );
      const page = await ctx.newPage();
      page.on('pageerror', (e) => console.error(`[${s.name}]`, e.message));
      await page.goto(`http://localhost:${PORT}/${s.url}`);
      await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
      if (s.steps) await runSteps(page, s.steps, out);
      if (s.video) {
        const video = page.video();
        await ctx.close();
        const file = path.join(out, `${s.name}.webm`);
        if (video) fs.renameSync(await video.path(), file);
        fs.rmSync(tmpVideo, { recursive: true, force: true });
        console.log(`ok ${path.relative(ROOT, file)}`);
        continue;
      }
      // celular em JPEG (qualidade alta, ~10× menor); documentos em PNG
      const file = path.join(out, `${s.name}.${s.desktop ? 'png' : 'jpg'}`);
      await page.screenshot(s.desktop ? { path: file, fullPage: true } : { path: file, type: 'jpeg', quality: 88 });
      console.log(`ok ${path.relative(ROOT, file)}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
