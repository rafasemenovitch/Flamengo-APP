/**
 * Lê a Loja Oficial do Flamengo (flamengo.com.br/loja) do jeito que um navegador leria: o mapa do
 * site (sitemaps/ecommerce.xml) dá as páginas de produto, e cada página traz os dados do produto
 * (nome, categorias, preço, preço anterior, parcelas, tamanhos com estoque, fotos e descrição).
 *
 * Regras (robots.txt de flamengo.com.br): nada em /api/*, /loja/busca/*, /entrar nem /minha-conta.
 * Uma página por vez, com intervalo, e cache local (tools/loja/.cache/) para não pedir de novo o
 * que já foi lido no mesmo dia.
 *
 * Uso: npx tsx tools/loja/fetch.ts [--limite N]
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://www.flamengo.com.br';
const SITEMAP = `${BASE}/sitemaps/ecommerce.xml`;
const CACHE = path.join(__dirname, '.cache');
const UA = 'FlamengoAppDemo/1.0 (leitura do catalogo publico; 1 pagina por segundo)';
const DELAY_MS = 1000;
const FORBIDDEN = [/^\/api\//, /^\/loja\/busca\//, /^\/entrar/, /^\/minha-conta/];

export interface RawProduct {
  slug: string;
  url: string;
  productId: string;
  productName: string;
  brand: string;
  breadcrumbs: { label: string; href?: string }[];
  categories: string[];
  badges: { id: string; label: string }[];
  priceValue: number | null;
  listPriceValue: number | null;
  installmentLabel: string | null;
  available: boolean;
  sizes: { label: string; available: boolean; priceValue: number | null }[];
  personalization: boolean;
  images: string[];
  descriptionHtml: string;
  fetchedAt: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string) {
  const u = new URL(url);
  if (u.host !== 'www.flamengo.com.br' || FORBIDDEN.some((re) => re.test(u.pathname)))
    throw new Error(`Fora do permitido: ${url}`);
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xml' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

/** Junta os pedaços do payload do Next.js (`self.__next_f.push([1,"..."])`) num texto só. */
function rscText(html: string) {
  let t = '';
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) t += JSON.parse(m[1]!) as string;
  return t;
}

/** O objeto JSON que contém `"productCode":` (o produto da página). */
function productObject(t: string): Record<string, unknown> | null {
  const i = t.indexOf('"productCode":');
  if (i < 0) return null;
  let depth = 0,
    s = i;
  for (; s > 0; s--) {
    const c = t[s];
    if (c === '}') depth++;
    else if (c === '{') {
      if (depth === 0) break;
      depth--;
    }
  }
  let e = s,
    d = 0,
    inStr = false;
  for (; e < t.length; e++) {
    const c = t[e];
    if (inStr) {
      if (c === '\\') e++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') d++;
    else if (c === '}') {
      d--;
      if (d === 0) break;
    }
  }
  try {
    return JSON.parse(t.slice(s, e + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Texto referenciado por "$71" no payload ("71:T4e1,<h2>..."). */
function refText(t: string, ref: unknown) {
  if (typeof ref !== 'string' || !ref.startsWith('$')) return typeof ref === 'string' ? ref : '';
  const id = ref.slice(1);
  const m = new RegExp(`(?:^|\\n)${id}:T([0-9a-f]+),`).exec(t);
  if (!m) return '';
  const start = m.index + m[0].length;
  // o tamanho vem em bytes (hexadecimal)
  const bytes = parseInt(m[1]!, 16);
  const buf = Buffer.from(t.slice(start, start + bytes * 2), 'utf8');
  return buf.subarray(0, bytes).toString('utf8');
}

export function parseProduct(slug: string, html: string): RawProduct | null {
  const t = rscText(html);
  const o = productObject(t);
  if (!o) return null;
  type Purchase = {
    availabilityTone?: string;
    sizes?: { label: string; available: boolean; priceValue: number | null }[];
    personalization?: unknown;
  };
  const purchase = (o.purchase ?? {}) as Purchase;
  const gallery = (o.gallery ?? {}) as { images?: { src: string }[] };
  return {
    slug,
    url: `${BASE}/loja/${slug}/p`,
    productId: String(o.productId ?? ''),
    productName: String(o.productName ?? ''),
    brand: String(o.brand ?? ''),
    breadcrumbs: (o.breadcrumbs as RawProduct['breadcrumbs']) ?? [],
    categories: (o.categories as string[]) ?? [],
    badges: ((o.badges as { id: string; label: string }[]) ?? []).map((b) => ({ id: b.id, label: b.label })),
    priceValue: (o.priceValue as number | null) ?? null,
    listPriceValue: (o.listPriceValue as number | null) ?? null,
    installmentLabel: (o.installmentLabel as string | null) ?? null,
    available: purchase.availabilityTone === 'available',
    sizes: (purchase.sizes ?? []).map((s) => ({ label: s.label, available: !!s.available, priceValue: s.priceValue ?? null })),
    personalization: !!purchase.personalization,
    images: (gallery.images ?? []).map((i) => i.src),
    descriptionHtml: refText(t, o.description),
    fetchedAt: new Date().toISOString(),
  };
}

async function main() {
  const limitArg = process.argv.indexOf('--limite');
  const limit = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity;
  fs.mkdirSync(CACHE, { recursive: true });
  const xml = await get(SITEMAP);
  const slugs = [...new Set([...xml.matchAll(/<loc>https:\/\/www\.flamengo\.com\.br\/loja\/([^<]+)\/p<\/loc>/g)].map((m) => m[1]!))];
  console.log(`${slugs.length} produtos no mapa do site`);
  const today = new Date().toISOString().slice(0, 10);
  let read = 0,
    cached = 0,
    failed = 0;
  for (const slug of slugs.slice(0, limit)) {
    const file = path.join(CACHE, `${decodeURIComponent(slug).replace(/[^a-z0-9-]/gi, '_')}.json`);
    if (fs.existsSync(file)) {
      const prev = JSON.parse(fs.readFileSync(file, 'utf8')) as RawProduct;
      if (prev.fetchedAt.slice(0, 10) === today) {
        cached++;
        continue;
      }
    }
    try {
      const html = await get(`${BASE}/loja/${slug}/p`);
      const p = parseProduct(slug, html);
      if (p) fs.writeFileSync(file, JSON.stringify(p));
      else failed++;
      read++;
      if (read % 25 === 0) console.log(`  ${read} lidos…`);
    } catch (e) {
      failed++;
      console.log(`  falhou ${slug}: ${(e as Error).message}`);
    }
    await sleep(DELAY_MS);
  }
  console.log(`ok: ${read} lidos, ${cached} do cache, ${failed} sem dados`);
}

if (require.main === module) void main();
