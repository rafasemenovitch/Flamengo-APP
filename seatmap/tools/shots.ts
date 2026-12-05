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
import { chromium } from 'playwright-core';

import { serve } from './serve';

const ROOT = path.resolve(__dirname, '../..');
const PORT = 8791;
const CHROME =
  process.env.CHROME_PATH ??
  ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) =>
    fs.existsSync(p)
  );

type Shot = {
  name: string;
  url: string;
  /** Página de documento (largura de computador, página inteira) em vez de celular. */
  desktop?: boolean;
};

const PHASES: Record<string, Shot[]> = {
  '1': [
    { name: '01-planta-maracana', url: 'seatmap/dev/report.html?stadium=maracana', desktop: true },
    { name: '02-planta-maracana-bloco-104', url: 'seatmap/dev/report.html?stadium=maracana&block=104', desktop: true },
    { name: '03-planta-teste', url: 'seatmap/dev/report.html?stadium=_teste', desktop: true },
  ],
  '2': [
    { name: '01-aerea-dia', url: 'seatmap/dev/index.html?cam=aerea&luz=dia&q=alto&sempainel' },
    { name: '02-aerea-noite', url: 'seatmap/dev/index.html?cam=aerea&luz=noite&q=alto&sempainel' },
    { name: '03-alta-dia', url: 'seatmap/dev/index.html?cam=alta&luz=dia&q=alto&sempainel' },
    { name: '04-perto-dia', url: 'seatmap/dev/index.html?cam=perto&luz=dia&q=alto&sempainel' },
    { name: '05-perto-noite', url: 'seatmap/dev/index.html?cam=perto&luz=noite&q=alto&sempainel' },
    { name: '06-baixa-dia', url: 'seatmap/dev/index.html?cam=baixa&luz=dia&q=alto&sempainel' },
    { name: '06-baixa-noite', url: 'seatmap/dev/index.html?cam=baixa&luz=noite&q=alto&sempainel' },
    { name: '06-tijuca-dia', url: 'seatmap/dev/index.html?cam=tijuca&luz=dia&q=alto&sempainel' },
    { name: '07-dentro-dia', url: 'seatmap/dev/index.html?cam=dentro&luz=dia&q=alto&sempainel' },
    { name: '08-dentro-noite', url: 'seatmap/dev/index.html?cam=dentro&luz=noite&q=alto&sempainel' },
    { name: '09-aerea-dia-baixo', url: 'seatmap/dev/index.html?cam=aerea&luz=dia&q=baixo&sempainel' },
    { name: '10-desempenho-alto', url: 'seatmap/dev/index.html?cam=aerea&luz=dia&q=alto&fps' },
    { name: '10-desempenho-baixo', url: 'seatmap/dev/index.html?cam=aerea&luz=dia&q=baixo&fps' },
    { name: '11-teste-aerea', url: 'seatmap/dev/index.html?stadium=_teste&cam=aerea&luz=dia&q=alto&sempainel' },
  ],
};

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
      const ctx = await browser.newContext(
        s.desktop
          ? { viewport: { width: 1840, height: 1200 }, deviceScaleFactor: 1.5 }
          : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }
      );
      const page = await ctx.newPage();
      page.on('pageerror', (e) => console.error(`[${s.name}]`, e.message));
      await page.goto(`http://localhost:${PORT}/${s.url}`);
      await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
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
