/**
 * Preços de ingresso por setor e plano de sócio no mapa de compra (demonstração).
 *
 * Fonte: NetVasco, 23/04/2026, citando o site oficial do Flamengo (Flamengo × Vasco no Maracanã):
 * Nação Maraca 1, 2 e 3, público geral e meia, por setor. O Sul não apareceu à venda ao Flamengo
 * nesse jogo (clássico): usa os valores do Norte (estimado). Sem Fronteiras e não sócio pagam a
 * inteira do público geral. Camarote não tem preço público: valor por pessoa demonstrativo.
 * Espaço Fla+: R$ 200 sócio e R$ 300 público geral, por pessoa (mesma fonte).
 */
export interface SectorPriceRow {
  maraca1: number;
  maraca2: number;
  maraca3: number;
  full: number;
  half: number;
}

/** Por `commerceSectorId`/setor do mapa de compra. */
export const SEATMAP_PRICES: Record<string, SectorPriceRow> = {
  norte: { maraca1: 30, maraca2: 42, maraca3: 48, full: 120, half: 60 },
  sul: { maraca1: 30, maraca2: 42, maraca3: 48, full: 120, half: 60 },
  'leste-sup': { maraca1: 35, maraca2: 49, maraca3: 56, full: 140, half: 70 },
  'leste-inf': { maraca1: 45, maraca2: 63, maraca3: 72, full: 180, half: 90 },
  'oeste-inf': { maraca1: 50, maraca2: 70, maraca3: 80, full: 200, half: 100 },
  'maracana-mais': { maraca1: 206.25, maraca2: 258.75, maraca3: 285, full: 600, half: 337.5 },
};

/** Camarote: preço por pessoa (demonstrativo). */
export const BOX_PRICE_PER_PERSON = 380;

export const ESPACO_FLA_PLUS = { member: 200, full: 300 };

/** Coluna de preço de cada plano (ids de MEMBERSHIP_PLANS). */
export const PLAN_COLUMN: Record<string, keyof SectorPriceRow> = {
  'plan-maraca-1': 'maraca1',
  'plan-maraca-2': 'maraca2',
  'plan-maraca-3': 'maraca3',
  'plan-sem-fronteiras': 'full',
};

/** Adversários de clássico: o Sul inteiro vai para o visitante. */
export const CLASSIC_OPPONENTS = ['Vasco', 'Fluminense', 'Botafogo'];
