import type { Benefit, MemberCoupon, MembershipPlan, MembershipProgramInfo } from '@/types/commerce';
import type { SectorOffer } from '@/types/tickets';
import { demoDate } from './clock';


/**
 * PROGRAMA DE SÓCIO REAL ("Nação"), pesquisado em 06/11/2026.
 * - Estrutura, prioridades, descontos e convidados: site oficial (Maraca 1) e
 *   guia fla.app.br (nov/2025).
 * - Preços 2026 (reajuste de 10% em abr/2026): Sem Fronteiras e Maraca 1 em
 *   flamengorj.com.br e torcidaflamengo.com.br. Maraca 2 e 3 não tiveram o
 *   valor novo divulgado: ESTIMADOS (valor 2025 + 10%).
 * Conferir sempre em https://nacao.flamengo.com.br antes de apresentar.
 */
export const MEMBERSHIP_PROGRAM: MembershipProgramInfo = {
  name: 'Nação',
  checkedAt: '2026-11-06',
  priceNote:
    'Valores de referência pesquisados em nov/2026, após o reajuste de 10% de abril. Maraca 2 e Maraca 3 são estimativas (valor de 2025 + 10%).',
  officialUrl: 'https://nacao.flamengo.com.br',
  sources: [
    'flamengo.com.br — venda do plano Nação Maraca 1 (jan/2026)',
    'flamengorj.com.br e torcidaflamengo.com.br — reajuste de 10% (abr/2026)',
    'fla.app.br — guia dos planos Nação (nov/2025)',
  ],
};

export const MEMBERSHIP_PLANS: MembershipPlan[] = [
  {
    id: 'plan-sem-fronteiras',
    name: 'Nação Sem Fronteiras',
    monthlyPrice: 21.8,
    tier: 'bronze',
    ticketPriority: 4,
    ticketDiscountPct: 0,
    audience: 'Para quem mora fora do Rio ou acompanha o time como visitante',
    guests: 'Até 2 por jogo',
    tagline: 'Para quem torce longe do Rio',
    facts: [
      { value: '4º', label: 'na fila de compra' },
      { value: '2', label: 'jogos por ano no Maracanã' },
      { value: '2', label: 'convidados por jogo' },
    ],
    details: [
      { title: 'Prioridade fora do Rio', text: 'Nos jogos do Flamengo como visitante, fora do estado, você compra antes do público geral.' },
      { title: '2 jogos por ano no Maracanã', text: 'Vale qualquer jogo da temporada, menos semifinais e finais.' },
      { title: 'Pré-venda', text: '10% dos ingressos de cada jogo ficam reservados para sócios.' },
      { title: 'Convidados', text: 'Até 2 por jogo.' },
      { title: 'Parceiros e embaixadas', text: 'Descontos na rede de parceiros e nas embaixadas da Nação pelo Brasil. As ofertas mudam ao longo do ano.' },
    ],
    benefits: [
      'Prioridade em jogos como visitante, fora do RJ',
      'Até 2 jogos por ano no Maracanã (exceto semifinais e finais)',
      'Acesso à pré-venda (10% da carga reservada a sócios)',
      'Descontos com parceiros e embaixadas',
    ],
  },
  {
    id: 'plan-maraca-3',
    name: 'Nação Maraca 3',
    monthlyPrice: 67.1,
    priceIsEstimate: true,
    tier: 'silver',
    ticketPriority: 3,
    ticketDiscountPct: 60,
    guests: '1 convidado + opcionais',
    tagline: 'Para ir a alguns jogos no Maracanã',
    facts: [
      { value: '60%', label: 'na inteira' },
      { value: '3º', label: 'na fila de compra' },
      { value: '1', label: 'convidado' },
    ],
    details: [
      { title: '60% na inteira', text: 'Desconto sobre o preço da inteira em todo jogo do Flamengo no Maracanã.' },
      { title: 'Nível 3 na fila', text: 'Na pré-venda, você compra depois do Maraca 1 e do Maraca 2. No mesmo nível, quem é sócio há mais tempo compra antes.' },
      { title: 'Pré-venda', text: '10% dos ingressos de cada jogo ficam reservados para sócios.' },
      { title: 'Pacote Maracanã', text: 'Acesso ao pacote de jogos da temporada, pela ordem da fila.' },
      { title: 'Convidados', text: '1 convidado, com opcionais pagos à parte.' },
    ],
    benefits: [
      '60% de desconto sobre a inteira no Maracanã',
      'Prioridade nível 3 na compra',
      'Acesso à pré-venda (10% da carga reservada a sócios)',
      'Rating que valoriza o tempo de permanência',
      'Acesso ao Pacote Maracanã',
    ],
  },
  {
    id: 'plan-maraca-2',
    name: 'Nação Maraca 2',
    monthlyPrice: 165,
    priceIsEstimate: true,
    tier: 'gold',
    ticketPriority: 2,
    ticketDiscountPct: 65,
    highlight: 'Equilíbrio',
    guests: '2 convidados + 2 opcionais (R$ 60/mês cada)',
    tagline: 'Para quem vai a quase todo jogo',
    facts: [
      { value: '65%', label: 'na inteira' },
      { value: '2º', label: 'na fila de compra' },
      { value: '2', label: 'convidados' },
    ],
    details: [
      { title: '65% na inteira', text: 'Desconto sobre o preço da inteira em todo jogo do Flamengo no Maracanã.' },
      { title: 'Nível 2 na fila', text: 'Na pré-venda, só o Maraca 1 compra antes de você. No mesmo nível, quem é sócio há mais tempo compra antes.' },
      { title: 'Pré-venda', text: '10% dos ingressos de cada jogo ficam reservados para sócios.' },
      { title: 'Pacote Maracanã', text: 'Acesso ao pacote de jogos da temporada, pela ordem da fila.' },
      { title: 'Caminho para o Maraca 1', text: 'Quando abre vaga no Maraca 1, você tem prioridade para migrar.' },
      { title: 'Convidados', text: '2 convidados e mais 2 opcionais, por R$ 60/mês cada.' },
    ],
    benefits: [
      '65% de desconto sobre a inteira no Maracanã',
      'Prioridade nível 2 na compra',
      'Acesso à pré-venda (10% da carga reservada a sócios)',
      'Rating que valoriza o tempo de permanência',
      'Prioridade de migração para o Maraca 1',
      'Acesso ao Pacote Maracanã',
    ],
  },
  {
    id: 'plan-maraca-1',
    name: 'Nação Maraca 1',
    monthlyPrice: 357.94,
    tier: 'black',
    ticketPriority: 1,
    ticketDiscountPct: 75,
    highlight: 'Vagas limitadas',
    guests: 'Até 3 convidados (R$ 60/mês cada)',
    tagline: 'Seu lugar garantido a temporada inteira',
    facts: [
      { value: '75%', label: 'na inteira' },
      { value: '1º', label: 'na fila de compra' },
      { value: '3', label: 'convidados' },
    ],
    details: [
      { title: 'Lugar garantido', text: 'Seu lugar no Maracanã está reservado em todos os jogos do Flamengo como mandante, o ano todo.' },
      { title: '75% na inteira', text: 'Desconto sobre o preço da inteira em todo jogo do Flamengo no Maracanã.' },
      { title: 'Primeiro na fila', text: 'Prioridade máxima na compra de todos os jogos como mandante no Maracanã.' },
      { title: 'Pacote Maracanã', text: 'Prioridade na compra do pacote de jogos da temporada.' },
      { title: 'Convidados', text: 'Até 3, por R$ 60/mês cada.' },
    ],
    benefits: [
      'Garantia do seu lugar o ano todo no Maracanã',
      '75% de desconto sobre a inteira',
      'Prioridade máxima na compra para todos os jogos como mandante no Maracanã',
      'Rating que valoriza o tempo de permanência',
      'Prioridade na compra do Pacote Maracanã',
    ],
  },
];

/**
 * Descontos de sócio para usar agora. O da Loja é o mesmo dos produtos (`memberDiscountPct`);
 * os de parceiros são genéricos e demonstrativos (sem marca, código sempre DEMONSTRATIVO).
 */
export const MEMBER_COUPONS: MemberCoupon[] = [
  { id: 'c-loja', value: '15%', label: 'em produtos', where: 'Loja do Fla', route: 'Store', isDemo: true },
  { id: 'c-restaurante', value: '10%', label: 'em dia de jogo', where: 'Restaurantes', isDemo: true },
  { id: 'c-academia', value: '20%', label: 'na mensalidade', where: 'Academias', isDemo: true },
];

/** Benefícios do programa (fontes acima). Os de parceiros variam e são ilustrativos. */
export const BENEFITS: Benefit[] = [
  {
    id: 'b1',
    title: 'Pré-venda exclusiva',
    partner: 'Ingressos',
    description: 'Todos os planos acessam a pré-venda, com 10% da carga reservada a sócios.',
    category: 'ingressos',
    isDemo: true,
  },
  {
    id: 'b2',
    title: 'Prioridade por plano e rating',
    partner: 'Ingressos',
    description:
      'A fila de compra segue o plano (Maraca 1 → 2 → 3 → Sem Fronteiras) e o tempo de permanência.',
    category: 'ingressos',
    isDemo: true,
  },
  {
    id: 'b3',
    title: 'Desconto sobre a inteira',
    partner: 'Ingressos',
    description: 'De 60% (Maraca 3) a 75% (Maraca 1) em jogos no Maracanã.',
    category: 'ingressos',
    isDemo: true,
  },
  {
    id: 'b4',
    title: 'Pacote Maracanã',
    partner: 'Ingressos',
    description: 'Planos Maraca têm acesso ao pacote de jogos da temporada, por ordem de prioridade.',
    category: 'experiencias',
    isDemo: true,
  },
  {
    id: 'b5',
    title: 'Parceiros e embaixadas',
    partner: 'Rede de parceiros',
    description: 'Descontos com parceiros e embaixadas da Nação pelo Brasil. Ofertas variam.',
    category: 'parceiros',
    isDemo: true,
  },
];

/** Setores à venda. Inteira/meia são demonstrativas; o preço de sócio aplica 65% (plano Maraca 2 do torcedor demo). */
export const SECTOR_OFFERS: SectorOffer[] = [
  {
    sectorId: 'norte',
    name: 'Norte',
    gate: 'E',
    priceFull: 120,
    priceHalf: 60,
    priceMember: 42,
    availability: 'few-left',
  },
  {
    sectorId: 'sul',
    name: 'Sul',
    gate: 'C',
    priceFull: 120,
    priceHalf: 60,
    priceMember: 42,
    availability: 'available',
  },
  {
    sectorId: 'leste-inf',
    name: 'Leste Inferior',
    gate: 'D',
    priceFull: 160,
    priceHalf: 80,
    priceMember: 56,
    availability: 'available',
  },
  {
    sectorId: 'leste-sup',
    name: 'Leste Superior',
    gate: 'D',
    priceFull: 140,
    priceHalf: 70,
    priceMember: 49,
    availability: 'available',
  },
  {
    sectorId: 'oeste-inf',
    name: 'Oeste Inferior',
    gate: 'A',
    priceFull: 220,
    priceHalf: 110,
    priceMember: 77,
    availability: 'few-left',
  },
  {
    sectorId: 'oeste-sup',
    name: 'Oeste Superior',
    gate: 'A',
    priceFull: 190,
    priceHalf: 95,
    priceMember: 66,
    availability: 'sold-out',
  },
  {
    sectorId: 'visitante',
    name: 'Visitante',
    gate: 'B',
    priceFull: 120,
    priceHalf: 60,
    priceMember: 120,
    availability: 'available',
  },
];

export const SALE_PHASES = [
  { audience: 'Sócio Maracanã e Manto Sagrado', startsAt: demoDate(-3, '10:00') },
  { audience: 'Demais sócios', startsAt: demoDate(-2, '10:00') },
  { audience: 'Público geral', startsAt: demoDate(-1, '10:00') },
];
