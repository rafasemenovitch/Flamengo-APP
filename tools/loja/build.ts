/**
 * Monta o catálogo do app (src/data/store/catalog.ts) a partir do que tools/loja/fetch.ts leu da
 * Loja Oficial: só produtos com estoque, separados nas seções do app, com preço, preço anterior,
 * parcelas, tamanhos, fotos e a descrição em texto simples (curta).
 *
 * Uso: npx tsx tools/loja/build.ts
 */
import fs from 'node:fs';
import path from 'node:path';

import type { RawProduct } from './fetch';

const CACHE = path.join(__dirname, '.cache');
const OUT = path.join(__dirname, '../../src/data/store/catalog.ts');

type Section = 'mantos' | 'roupas' | 'infantil' | 'bones' | 'acessorios';

function sectionOf(p: RawProduct): Section {
  const crumbs = p.breadcrumbs.map((b) => b.label);
  const top = crumbs[1] ?? '';
  const sub = crumbs[2] ?? '';
  const name = p.productName.toLowerCase();
  if (top === 'Infantil' || /infantil|juvenil|baby|bebê|bebe/.test(name)) return 'infantil';
  if (top === 'Mantos' || top === 'Camisas Personalizadas' || /^manto /.test(name)) return 'mantos';
  if (top === 'Acessórios') return sub === 'Bonés' ? 'bones' : 'acessorios';
  if (/^bon[eé] /.test(name)) return 'bones';
  if (['Masculino', 'Feminino', 'Linha Adidas', 'Mengo Estudio', 'Calçados', 'Coleção'].includes(top)) return 'roupas';
  return 'acessorios';
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

/** HTML da descrição → parágrafos e itens em texto simples, sem o chamado de venda do fim. */
function describe(html: string) {
  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => decode(m[1]!.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 20 && !/^compre na loja oficial/i.test(t));
  const items = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)]
    .map((m) => decode(m[1]!.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  // até ~420 caracteres de texto corrido: o resto fica no site oficial
  const text: string[] = [];
  let used = 0;
  for (const p of paragraphs) {
    if (used + p.length > 420 && text.length) break;
    text.push(p);
    used += p.length;
  }
  return { text, items: items.slice(0, 8) };
}

/** "Ou 4x de R$ 87,49" → { count: 4, value: 87.49 }. */
function installments(label: string | null) {
  const m = /(\d+)x de R\$\s?([\d.]+,\d{2})/.exec(label ?? '');
  if (!m) return null;
  return { count: Number(m[1]), value: Number(m[2]!.replace(/\./g, '').replace(',', '.')) };
}

/** Nome em maiúsculas ("BALDE DE PIPOCA 2,5L") vira só a primeira maiúscula. */
function tidyName(name: string) {
  if (name !== name.toUpperCase()) return name.trim();
  const lower = name.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1).replace(/\bflamengo\b/g, 'Flamengo').replace(/\bcrf\b/g, 'CRF');
}

function main() {
  const raws = fs
    .readdirSync(CACHE)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8')) as RawProduct);
  const products = raws
    .filter((p) => p.available && p.priceValue && p.images.length)
    .map((p) => {
      const { text, items } = describe(p.descriptionHtml);
      const list = p.listPriceValue && p.listPriceValue > p.priceValue! + 0.009 ? p.listPriceValue : null;
      return {
        id: p.productId,
        slug: p.slug,
        name: tidyName(p.productName),
        brand: p.brand,
        section: sectionOf(p),
        path: p.breadcrumbs.slice(1, -1).map((b) => b.label),
        price: p.priceValue!,
        listPrice: list,
        installments: installments(p.installmentLabel),
        sizes: p.sizes.map((s) => ({ label: s.label, available: s.available })),
        images: p.images.slice(0, 5).map((u) => u.replace(/\?v=\d+$/, '')),
        description: text,
        details: items,
        personalization: p.personalization,
        url: p.url,
      };
    })
    // destaque: o manto de jogo do ano primeiro, depois a coleção do ano, promoção e preço
    .sort((a, b) => {
      // o manto de jogo comum primeiro; os já personalizados (com nome de jogador) depois
      const manto = (n: string) =>
        /^Manto Flamengo Jogo 1 Adidas 2026$/.test(n) ? 4 : /–|-\s*\w+ \d+$/.test(n) ? 0 : /^Manto Flamengo Jogo \d .*2026/.test(n) ? 3 : /^Manto /.test(n) ? 1 : 0;
      const y = (n: string) => (/2026/.test(n) ? 1 : 0);
      return manto(b.name) - manto(a.name) || y(b.name) - y(a.name) || Number(!!b.listPrice) - Number(!!a.listPrice) || b.price - a.price;
    });
  // nomes repetidos (versões diferentes do mesmo produto): acrescenta o que o endereço tem a mais
  const byName = new Map<string, typeof products>();
  for (const p of products) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const words = (slug: string) => slug.split('-').filter(Boolean);
    const common = words(group[0]!.slug).filter((w) => group.every((g) => words(g.slug).includes(w)));
    for (const p of group) {
      const extra = words(p.slug).filter((w) => !common.includes(w) && !/^\d+$/.test(w));
      if (extra.length) p.name = `${p.name} (${extra.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')})`;
    }
  }
  const date = raws.reduce((d, p) => (p.fetchedAt > d ? p.fetchedAt : d), '').slice(0, 10);
  const count = (s: Section) => products.filter((p) => p.section === s).length;
  const body = `/**
 * GERADO por \`npm run loja:data\` (tools/loja/) a partir da Loja Oficial do Flamengo
 * (flamengo.com.br/loja), lida em ${date}. Não editar à mão. Fontes e regras: ./SOURCES.md.
 */
import type { StoreProduct } from '@/types/commerce';

export const CATALOG_READ_AT = '${date}';

export const CATALOG: StoreProduct[] = ${JSON.stringify(products, null, 0)};
`;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, body);
  console.log(
    `ok ${products.length} produtos (de ${raws.length} lidos): mantos ${count('mantos')}, roupas ${count('roupas')}, infantil ${count('infantil')}, bonés ${count('bones')}, acessórios ${count('acessorios')} · ${(body.length / 1024).toFixed(0)} KB`
  );
}

main();
