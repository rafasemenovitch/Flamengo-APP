/**
 * Curadoria do Maracanã para o mapa de compra. Transcrição dos "Mapas de Assentos" 1 a 5 do
 * Manual da Instalação do Complexo do Maracanã (Gov. RJ, 2019, pp. 18–23), regras de venda
 * pesquisadas em 05/12/2026 e as estimativas de geometria (marcadas como tal).
 *
 * `seatmap/tools/build-spec.ts` lê este arquivo e gera assets/stadiums/maracana/seatmap/stadium.spec.json.
 * Para mudar o estádio, mude aqui e rode `npm run seat:data`; nunca edite o JSON à mão.
 */

export const SOURCES = {
  manual2019: {
    title: 'Manual da Instalação do Complexo do Maracanã (Anexo X), Gov. RJ',
    url: 'https://www.rj.gov.br/casacivil/sites/default/files/arquivos_paginas/13.Anexo%20X%20-%20Manual%20de%20Instala%C3%A7%C3%A3o_0.pdf',
    date: '2019',
  },
  escopo2019: {
    title: 'Guia de Escopo Operacional (Anexo XI), Gov. RJ',
    url: 'https://www.rj.gov.br/casacivil/sites/default/files/arquivos_paginas/14.Anexo%20XI%20-%20Guia%20de%20Escopo%20Operacional_0.pdf',
    date: '2019',
  },
  osm: { title: 'OpenStreetMap (Overpass), © OpenStreetMap contributors, ODbL', url: 'https://www.openstreetmap.org', date: '05/12/2026' },
  modoMaracana: {
    title: 'Dados do Modo Maracanã (assets/stadiums/maracana/, SOURCES.md)',
    url: 'assets/stadiums/maracana/SOURCES.md',
    date: '11/2026',
  },
  diariodorio2026: {
    title: 'Diário do Rio: cobrança por lugares marcados provoca confusões no Maracanã',
    url: 'https://diariodorio.com/esporte/flamengo/2026/09/18/flamengo-se-classifica-mas-cobranca-por-lugares-marcados-provoca-confusoes-no-maracana.html',
    date: '18/09/2026',
  },
  goal2025: {
    title: 'Goal: o setor do Maracanã onde a torcida do Flamengo está proibida de ficar em pé',
    url: 'https://www.goal.com/br/listas/setor-maracana-onde-torcida-flamengo-esta-proibida-ficar-em-pe-jogos/blt0fce4c58cc7a7043',
    date: '30/01/2025',
  },
  lance2024: {
    title: 'Lance!: Ingressos do Flamengo, onde comprar?',
    url: 'https://www.lance.com.br/flamengo/ingressos-do-flamengo-onde-comprar.html',
    date: '18/10/2024',
  },
  netvasco2026: {
    title: 'NetVasco: informações sobre ingressos para Flamengo x Vasco (fonte: site oficial do Flamengo)',
    url: 'https://www.netvasco.com.br/n/383486/informacoes-sobre-ingressos-para-urubu-x-vasco',
    date: '23/04/2026',
  },
  lancePenarol: {
    title: 'Lance!: Flamengo obtém liberação para ter torcida no Setor Sul na Libertadores',
    url: 'https://www.lance.com.br/flamengo/penarol-libertadores.html',
    date: 's/d',
  },
  wikipedia: {
    title: 'Wikipédia: Estádio do Maracanã (seção Copa do Mundo de 2014)',
    url: 'https://pt.wikipedia.org/wiki/Est%C3%A1dio_do_Maracan%C3%A3',
    date: 'consulta 05/12/2026',
  },
  sbp: {
    title: 'schlaich bergermann partner: Stadium Maracanã (cobertura)',
    url: 'https://www.sbp.de/en/project/stadium-maracana-estadio-jornalista-mario-filho/',
    date: 'consulta 05/12/2026',
  },
} as const;
export type SourceId = keyof typeof SOURCES;

/** [obeso, acompanhante de obeso, cadeirante, acompanhante de cadeirante] como no manual. */
type Special = [number, number, number, number];
export interface ManualBlock {
  label: string;
  sector: string;
  seats: number;
  special?: Special;
}

const b = (label: string, sector: string, seats: number, special?: Special): ManualBlock => ({
  label,
  sector,
  seats,
  special,
});

/**
 * Nível 1, volta inteira no sentido da numeração (anti-horário visto de cima), começando no
 * Oeste junto ao Norte. Blocos divididos entre setores aparecem em partes (ex.: 103 Oeste e 103
 * Maracanã Mais). Mapa de Assentos 1, total 28.223.
 */
export const LEVEL1: ManualBlock[] = [
  b('101', 'oeste-inferior', 955, [2, 2, 0, 0]),
  b('102', 'oeste-inferior', 1157, [3, 3, 2, 2]),
  b('103', 'oeste-inferior', 543, [1, 1, 2, 2]),
  b('103', 'maracana-mais', 574, [0, 0, 2, 2]),
  b('104', 'maracana-mais', 972, [8, 8, 4, 4]),
  b('105', 'maracana-mais', 611, [0, 0, 2, 2]),
  b('105', 'oeste-inferior', 507, [1, 1, 2, 2]),
  b('106', 'oeste-inferior', 1151, [3, 3, 2, 2]),
  b('107', 'oeste-inferior', 954, [2, 2, 0, 0]),
  b('107', 'sul-inferior', 48),
  b('108', 'sul-inferior', 841, [1, 1, 0, 0]),
  b('109', 'sul-inferior', 822, [1, 1, 3, 3]),
  b('110', 'sul-inferior', 794, [0, 0, 6, 6]),
  b('111', 'sul-inferior', 814, [2, 2, 3, 3]),
  b('112', 'sul-inferior', 831, [2, 2, 3, 3]),
  b('113', 'sul-inferior', 794, [0, 0, 6, 6]),
  b('114', 'sul-inferior', 825, [1, 1, 3, 3]),
  b('115', 'sul-inferior', 853, [1, 1, 0, 0]),
  b('116', 'sul-inferior', 48),
  b('116', 'leste-inferior', 978, [2, 2, 0, 0]),
  b('117', 'leste-inferior', 437, [2, 2, 0, 0]),
  b('117', 'leste-mais', 627, [1, 1, 2, 2]),
  b('118', 'leste-mais', 1165, [2, 2, 2, 2]),
  b('119', 'leste-mais', 1221, [2, 2, 0, 0]),
  b('120', 'leste-mais', 1165, [2, 2, 2, 2]),
  b('121', 'leste-mais', 616, [0, 0, 2, 2]),
  b('121', 'leste-inferior', 453, [2, 2, 0, 0]),
  b('122', 'leste-inferior', 989, [2, 2, 0, 0]),
  b('122', 'norte-inferior', 48),
  b('123', 'norte-inferior', 850, [1, 1, 0, 0]),
  b('124', 'norte-inferior', 824, [1, 1, 3, 3]),
  b('125', 'norte-inferior', 785, [2, 2, 6, 6]),
  b('126', 'norte-inferior', 733, [2, 2, 3, 3]),
  b('127', 'norte-inferior', 731, [2, 2, 3, 3]),
  b('128', 'norte-inferior', 792, [2, 2, 6, 6]),
  b('129', 'norte-inferior', 822, [1, 1, 3, 3]),
  b('130', 'norte-inferior', 845, [1, 1, 0, 0]),
  // O manual lista "101 NORTE 48" no fim: a ponta Norte do bloco 101, fechando a volta.
  b('101', 'norte-inferior', 48),
];

/** Nível 2, Sul (201–219) e Norte (220–238). Mapa de Assentos 2: 11.684 e 11.437. */
export const LEVEL2_SUL: ManualBlock[] = [
  b('201', 'sul-superior-2', 64, [1, 1, 0, 0]),
  b('202', 'sul-superior-2', 526),
  b('203', 'sul-superior-2', 860, [2, 2, 2, 2]),
  b('204', 'sul-superior-2', 533),
  b('205', 'sul-superior-2', 861, [2, 2, 2, 2]),
  b('206', 'sul-superior-2', 445),
  b('207', 'sul-superior-2', 842, [2, 2, 0, 0]),
  b('208', 'sul-superior-2', 535),
  b('209', 'sul-superior-2', 789, [1, 1, 0, 0]),
  b('210', 'sul-superior-2', 602, [1, 1, 0, 0]),
  b('211', 'sul-superior-2', 859, [2, 2, 0, 0]),
  b('212', 'sul-superior-2', 530),
  b('213', 'sul-superior-2', 859, [3, 3, 0, 0]),
  b('214', 'sul-superior-2', 535),
  b('215', 'sul-superior-2', 858, [2, 2, 2, 2]),
  b('216', 'sul-superior-2', 531),
  b('217', 'sul-superior-2', 865, [1, 1, 2, 2]),
  b('218', 'sul-superior-2', 528),
  b('219', 'sul-superior-2', 62, [1, 1, 0, 0]),
];
export const LEVEL2_NORTE: ManualBlock[] = [
  b('220', 'norte-superior-2', 62, [1, 1, 0, 0]),
  b('221', 'norte-superior-2', 520),
  b('222', 'norte-superior-2', 864, [1, 1, 2, 2]),
  b('223', 'norte-superior-2', 530),
  b('224', 'norte-superior-2', 858, [2, 2, 2, 2]),
  b('225', 'norte-superior-2', 536),
  b('226', 'norte-superior-2', 861, [3, 3, 0, 0]),
  b('227', 'norte-superior-2', 527),
  b('228', 'norte-superior-2', 868, [2, 2, 0, 0]),
  b('229', 'norte-superior-2', 525),
  b('230', 'norte-superior-2', 863, [2, 2, 0, 0]),
  b('231', 'norte-superior-2', 523),
  b('232', 'norte-superior-2', 528, [3, 3, 0, 0]),
  b('233', 'norte-superior-2', 528, [3, 3, 0, 0]),
  b('234', 'norte-superior-2', 868, [2, 2, 2, 2]),
  b('235', 'norte-superior-2', 526),
  b('236', 'norte-superior-2', 862, [1, 1, 2, 2]),
  b('237', 'norte-superior-2', 525),
  b('238', 'norte-superior-2', 63, [1, 1, 0, 0]),
];

/** Nível 3, Leste Superior (301–313). Mapa de Assentos 3: 9.954. */
export const LEVEL3_LESTE: ManualBlock[] = [
  b('301', 'leste-superior', 923, [0, 0, 2, 2]),
  b('302', 'leste-superior', 622),
  b('303', 'leste-superior', 824, [1, 1, 2, 2]),
  b('304', 'leste-superior', 704),
  b('305', 'leste-superior', 858, [2, 2, 0, 0]),
  b('306', 'leste-superior', 563),
  b('307', 'leste-superior', 912, [2, 2, 0, 0]),
  b('308', 'leste-superior', 590),
  b('309', 'leste-superior', 854, [2, 2, 0, 0]),
  b('310', 'leste-superior', 750),
  b('311', 'leste-superior', 740, [1, 1, 2, 2]),
  b('312', 'leste-superior', 730),
  b('313', 'leste-superior', 884, [0, 0, 2, 2]),
];

/** Nível 5: Oeste (cativas e imprensa), Sul (sem o 519) e Norte (sem o 536). Mapa de Assentos 4: 14.140. */
export const LEVEL5_OESTE: ManualBlock[] = [
  b('501', 'cativas-oeste', 551),
  b('502', 'cativas-oeste', 549),
  b('503', 'cativas-oeste', 520, [0, 0, 7, 7]),
  b('504', 'cativas-oeste', 437),
  b('505', 'cativas-oeste', 448),
  b('506', 'imprensa-oeste', 264),
  b('507', 'cativas-oeste', 448),
  b('508', 'cativas-oeste', 434),
  b('509', 'cativas-oeste', 519, [0, 0, 7, 7]),
  b('510', 'cativas-oeste', 561),
  b('511', 'cativas-oeste', 552),
];
export const LEVEL5_SUL: ManualBlock[] = [
  ['512', 99],
  ['513', 222],
  ['514', 275],
  ['515', 279],
  ['516', 276],
  ['517', 275],
  ['518', 537],
  ['520', 222],
  ['521', 246],
  ['522', 260],
  ['523', 274],
  ['524', 272],
  ['525', 276],
  ['526', 274],
  ['527', 265],
  ['528', 236],
  ['529', 138],
].map(([l, n]) => b(l as string, 'sul-superior-5', n as number));
export const LEVEL5_NORTE: ManualBlock[] = [
  ['530', 130],
  ['531', 234],
  ['532', 274],
  ['533', 273],
  ['534', 274],
  ['535', 548],
  ['537', 259],
  ['538', 249],
  ['539', 225],
  ['540', 248],
  ['541', 273],
  ['542', 275],
  ['543', 273],
  ['544', 274],
  ['545', 272],
  ['546', 236],
  ['547', 114],
].map(([l, n]) => b(l as string, 'norte-superior-5', n as number));

/** Totais publicados no manual, conferidos pelo build. */
export const MANUAL_TOTALS = {
  level1: 28223,
  level2Sul: 11684,
  level2Norte: 11437,
  level3: 9954,
  level5Oeste: 5283,
  level5Sul: 4426,
  level5Norte: 4431,
  camarotesOeste2: 733,
  camarotesLeste2: 675,
  camarotesOeste3: 792,
  estadio: 77638,
};

/** Camarotes (Mapa de Assentos 5). Lugares de cada um, na ordem do manual. */
export const BOXES_OESTE_2: [string, number][] = [
  14, 14, 16, 16, 18, 18, 16, 16, 16, 16, 16, 16, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 19, 19, 16, 16, 18,
  18, 16, 16, 19, 17, 15, 15, 15,
].map((n, i) => [String(201 + i), n]);
/** Leste nível 2: 258–260 formam o Lounge Bossa Nova; a lotação dele é o total menos os demais. */
export const BOXES_LESTE_2: [string, number][] = [
  ['240', 15], ['241', 15], ['242', 13], ['243', 17], ['244', 19], ['245', 16], ['246', 16], ['247', 17], ['248', 17],
  ['249', 16], ['250', 19], ['251', 19], ['252', 19], ['253', 23], ['254', 23], ['255', 23], ['256', 23], ['257', 23],
  ['lounge-bossa-nova', 0], ['261', 23], ['262', 23], ['263', 23], ['264', 23], ['265', 23], ['266', 23], ['267', 17],
  ['268', 17], ['269', 16], ['270', 16], ['271', 19], ['272', 19], ['273', 19], ['274', 19], ['275', 16], ['276', 16],
  ['277', 15], ['278', 15],
];
export const BOXES_OESTE_3: [string, number][] = [
  ['301', 22], ['302', 22], ['303', 21], ['304', 22], ['305', 20], ['306', 20], ['307', 20], ['308', 20], ['309', 21],
  ['310', 21], ['311', 19], ['312', 19], ['313', 23], ['314', 23], ['315', 22], ['316', 40], ['tribuna-de-honra', 82],
  ['317', 39], ['318', 23], ['319', 23], ['320', 23], ['321', 19], ['322', 19], ['323', 23], ['324', 20], ['325', 20],
  ['326', 20], ['327', 20], ['328', 20], ['329', 23], ['330', 21], ['331', 21], ['332', 21],
];

/**
 * Setores. Ids iguais aos do Modo Maracanã. Regras de venda (jogos do Flamengo):
 * - assento marcado no Oeste Inferior (Diário do Rio, 18/09/2026) e no Maracanã Mais (Goal 2025;
 *   NetVasco 2026: "assistido sentado"); setor livre nos demais;
 * - biometria facial é o único meio de acesso (NetVasco 2026, site oficial): vale para todos;
 * - Espaço Fla+ soma-se a Leste Inferior ou Oeste Inferior (NetVasco 2026);
 * - Leste Mais apareceu à venda em 2026, mas fica fora do mapa por padrão (não está na lista
 *   de setores do pedido); cativas e imprensa não são vendidas.
 */
type SectorCuration = {
  id: string;
  name: string;
  ticketName: string;
  side: 'norte' | 'sul' | 'leste' | 'oeste';
  level: string;
  kind: 'arquibancada' | 'premium' | 'camarote' | 'cativa' | 'imprensa';
  seatingRule: 'assentoMarcado' | 'setorLivre';
  purchasable: boolean;
  commerceSectorId?: string;
  gates: string[];
  extras?: string[];
  source: SourceId[];
  confidence: 'confirmado' | 'fonte_unica' | 'estimado';
  note?: string;
};
export const SECTORS: SectorCuration[] = [
  {
    id: 'norte-inferior', name: 'Cadeira Norte Inferior', ticketName: 'Norte', side: 'norte', level: '1',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'norte', gates: ['E', 'F'],
    source: ['manual2019', 'netvasco2026', 'modoMaracana'], confidence: 'confirmado',
  },
  {
    id: 'norte-superior-2', name: 'Cadeira Norte Superior (nível 2)', ticketName: 'Norte', side: 'norte', level: '2',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'norte', gates: ['E', 'F'],
    source: ['manual2019', 'netvasco2026', 'modoMaracana'], confidence: 'confirmado',
  },
  {
    id: 'norte-superior-5', name: 'Cadeira Norte Superior (nível 5)', ticketName: 'Norte', side: 'norte', level: '5',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'norte', gates: ['D'],
    source: ['manual2019', 'modoMaracana'], confidence: 'confirmado', note: 'A rampa D dá acesso ao nível 5 Norte e Sul (manual, p. 31).',
  },
  {
    id: 'sul-inferior', name: 'Cadeira Sul Inferior', ticketName: 'Sul', side: 'sul', level: '1',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'sul', gates: ['B', 'C'],
    source: ['manual2019', 'lancePenarol', 'modoMaracana'], confidence: 'fonte_unica',
    note: 'Vendido ao Flamengo quando a partida não destina o Sul inteiro ao visitante.',
  },
  {
    id: 'sul-superior-2', name: 'Cadeira Sul Superior (nível 2)', ticketName: 'Sul', side: 'sul', level: '2',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'sul', gates: ['B', 'C'],
    source: ['manual2019', 'modoMaracana'], confidence: 'fonte_unica',
  },
  {
    id: 'sul-superior-5', name: 'Cadeira Sul Superior (nível 5)', ticketName: 'Sul', side: 'sul', level: '5',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'sul', gates: ['D'],
    source: ['manual2019', 'modoMaracana'], confidence: 'fonte_unica',
  },
  {
    id: 'leste-inferior', name: 'Cadeira Leste Inferior', ticketName: 'Leste Inferior', side: 'leste', level: '1',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'leste-inf', gates: ['D'],
    extras: ['espaco-fla-plus'], source: ['manual2019', 'netvasco2026', 'modoMaracana'], confidence: 'confirmado',
  },
  {
    id: 'leste-mais', name: 'Leste Mais', ticketName: 'Leste Mais', side: 'leste', level: '1',
    kind: 'premium', seatingRule: 'setorLivre', purchasable: false, gates: ['D'],
    source: ['manual2019', 'modoMaracana'], confidence: 'fonte_unica',
    note: 'Premium Leste (blocos 117–121). Fora da venda do mapa por padrão; ligar aqui se o clube vender.',
  },
  {
    id: 'leste-superior', name: 'Cadeira Leste Superior', ticketName: 'Leste Superior', side: 'leste', level: '3',
    kind: 'arquibancada', seatingRule: 'setorLivre', purchasable: true, commerceSectorId: 'leste-sup', gates: ['D'],
    source: ['manual2019', 'netvasco2026', 'modoMaracana'], confidence: 'confirmado',
  },
  {
    id: 'oeste-inferior', name: 'Cadeira Oeste Inferior', ticketName: 'Oeste Inferior', side: 'oeste', level: '1',
    kind: 'arquibancada', seatingRule: 'assentoMarcado', purchasable: true, commerceSectorId: 'oeste-inf', gates: ['A'],
    extras: ['espaco-fla-plus'], source: ['manual2019', 'diariodorio2026', 'netvasco2026', 'modoMaracana'], confidence: 'fonte_unica',
    note: 'Lugar marcado cobrado desde 17/09/2026 (Diário do Rio); a reportagem fala em "alguns setores" sem listá-los.',
  },
  {
    id: 'maracana-mais', name: 'Maracanã Mais', ticketName: 'Maracanã Mais', side: 'oeste', level: '1',
    kind: 'premium', seatingRule: 'assentoMarcado', purchasable: true, gates: ['A'],
    source: ['manual2019', 'goal2025', 'netvasco2026', 'modoMaracana'], confidence: 'confirmado',
    note: '2.157 lugares nos blocos 103–105 (manual); assistido sentado (Goal 2025, NetVasco 2026).',
  },
  {
    id: 'camarotes-oeste-2', name: 'Camarotes Oeste (nível 2)', ticketName: 'Camarote', side: 'oeste', level: '2',
    kind: 'camarote', seatingRule: 'assentoMarcado', purchasable: true, gates: ['A'],
    source: ['manual2019', 'modoMaracana'], confidence: 'confirmado', note: 'Venda de camarote é demonstrativa.',
  },
  {
    id: 'camarotes-oeste-3', name: 'Camarotes e Tribuna (Oeste, nível 3)', ticketName: 'Camarote', side: 'oeste', level: '3',
    kind: 'camarote', seatingRule: 'assentoMarcado', purchasable: true, gates: ['A'],
    source: ['manual2019', 'modoMaracana'], confidence: 'confirmado', note: 'Venda de camarote é demonstrativa.',
  },
  {
    id: 'camarotes-leste-2', name: 'Camarotes Leste (nível 2)', ticketName: 'Camarote', side: 'leste', level: '2',
    kind: 'camarote', seatingRule: 'assentoMarcado', purchasable: true, gates: ['D'],
    source: ['manual2019', 'modoMaracana'], confidence: 'confirmado', note: 'Venda de camarote é demonstrativa.',
  },
  {
    id: 'cativas-oeste', name: 'Cadeiras Cativas (Oeste)', ticketName: 'Cativa', side: 'oeste', level: '5',
    kind: 'cativa', seatingRule: 'assentoMarcado', purchasable: false, gates: ['A'],
    source: ['manual2019', 'modoMaracana'], confidence: 'confirmado',
  },
  {
    id: 'imprensa-oeste', name: 'Imprensa (bloco 506)', ticketName: 'Imprensa', side: 'oeste', level: '5',
    kind: 'imprensa', seatingRule: 'assentoMarcado', purchasable: false, gates: ['A'],
    source: ['manual2019'], confidence: 'confirmado',
  },
];

/** Divisões do visitante. O padrão do jogo comum é o Sul superior; clássicos usam o Sul inteiro. */
export const VISITOR_PRESETS = {
  'sul-inteiro': {
    label: 'Sul inteiro (clássicos)',
    sectorIds: ['sul-inferior', 'sul-superior-2', 'sul-superior-5'],
    source: ['netvasco2026'],
  },
  'sul-superior': {
    label: 'Sul níveis 2 e 5 (Flamengo no Sul inferior)',
    sectorIds: ['sul-superior-2', 'sul-superior-5'],
    source: ['lancePenarol'],
  },
};
