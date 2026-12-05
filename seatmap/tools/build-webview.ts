/**
 * Gera o que o app usa do mapa de compra:
 *
 * 1. seatmap/build/seatMapHtml.js: HTML único da WebView, com three.js e o código de seatmap/web
 *    embutidos. Funciona sem internet (texturas, céu e luz são gerados na página).
 *    Não leva dados: a especificação chega do app pela mensagem `init`.
 * 2. src/services/seatmap/generated/<estádio>.js: a especificação do estádio num módulo que o
 *    Metro importa.
 *
 * Uso: npx tsx seatmap/tools/build-webview.ts   (parte de `npm run seat:build`)
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const STADIUMS = ['maracana'];

async function html() {
  const bundle = await build({
    entryPoints: [path.join(ROOT, 'seatmap/web/app.ts')],
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: 'es2020',
    logLevel: 'warning',
  });
  const js = bundle.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
#scene{position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none}</style>
</head><body><canvas id="scene"></canvas><script>${js}</script></body></html>`;
}

async function main() {
  const out = path.join(ROOT, 'seatmap/build');
  fs.mkdirSync(out, { recursive: true });
  const page = await html();
  fs.writeFileSync(path.join(out, 'seatMapHtml.js'), `// Gerado por seatmap/tools/build-webview.ts. Não editar.\nexport default ${JSON.stringify(page)};\n`);
  fs.writeFileSync(path.join(out, 'seatMapHtml.d.ts'), '/** HTML da WebView do mapa de compra (gerado). */\ndeclare const html: string;\nexport default html;\n');
  console.log(`ok seatmap/build/seatMapHtml.js (${(page.length / 1024).toFixed(0)} KB)`);

  const gen = path.join(ROOT, 'src/services/seatmap/generated');
  fs.mkdirSync(gen, { recursive: true });
  for (const id of STADIUMS) {
    const spec = fs.readFileSync(path.join(ROOT, 'assets/stadiums', id, 'seatmap/stadium.spec.json'), 'utf8');
    // JSON.parse de uma string carrega mais rápido que um objeto literal grande
    fs.writeFileSync(
      path.join(gen, `${id}.js`),
      `// Gerado por seatmap/tools/build-webview.ts a partir de assets/stadiums/${id}/seatmap/. Não editar.\nexport default JSON.parse(${JSON.stringify(JSON.stringify(JSON.parse(spec)))});\n`
    );
    fs.writeFileSync(path.join(gen, `${id}.d.ts`), "import type { StadiumSpec } from '../types';\n\ndeclare const spec: StadiumSpec;\nexport default spec;\n");
    console.log(`ok src/services/seatmap/generated/${id}.js`);
  }
  // índice por id do estádio: o serviço escolhe a especificação pelo local da partida, sem nome no código
  fs.writeFileSync(
    path.join(gen, 'index.js'),
    `// Gerado por seatmap/tools/build-webview.ts. Não editar.\n${STADIUMS.map((id, i) => `import s${i} from './${id}';`).join('\n')}\n\nexport const specs = { ${STADIUMS.map((id, i) => `${JSON.stringify(id)}: s${i}`).join(', ')} };\n`
  );
  fs.writeFileSync(
    path.join(gen, 'index.d.ts'),
    "import type { StadiumSpec } from '../types';\n\n/** Especificações dos estádios com mapa de compra, por id do local da partida. */\nexport declare const specs: Record<string, StadiumSpec>;\n"
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
