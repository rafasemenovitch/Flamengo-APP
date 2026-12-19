/**
 * Schema da especificação de um estádio para o mapa de compra (seatmap). Uma especificação
 * descreve geometria e regras comerciais. O gerador 3D (seatmap/web/generator) monta o estádio
 * só a partir dela, sem número mágico de estádio nenhum.
 *
 * Usado pelos testes e pelas ferramentas de build. O app NÃO importa este arquivo (o zod não
 * entra no bundle do app): os tipos de `types.ts` vêm daqui por `import type`.
 *
 * Referencial: metros, origem no centro do gramado. `u` no eixo maior do campo (+ para o lado
 * "norte" da especificação), `v` no eixo menor (+ para o lado "leste"). Ângulo φ em graus:
 * 0 = norte, 90 = leste, 180 = sul, 270 = oeste (sentido horário visto de cima).
 */
import { z } from 'zod';

export const ConfidenceSchema = z.enum(['confirmado', 'fonte_unica', 'estimado']);

/** Origem de um dado: ids de fontes do SOURCES.md + grau de confiança. */
const Provenance = {
  source: z.array(z.string()).min(1),
  confidence: ConfidenceSchema,
  note: z.string().optional(),
};

/** Contorno fechado em planta, centrado na origem. */
export const ShapeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('superellipse'),
    a: z.number().positive(),
    b: z.number().positive(),
    n: z.number().min(1),
  }),
  z.object({
    kind: z.literal('roundedRect'),
    a: z.number().positive(),
    b: z.number().positive(),
    r: z.number().min(0),
  }),
  /** Raio por ângulo: `radii[i]` vale em φ = i·360/radii.length (interpolação linear). */
  z.object({ kind: z.literal('radial'), radii: z.array(z.number().positive()).min(8) }),
]);

/** Faixa angular percorrida no sentido da numeração. `from` e `to` em graus (φ). */
const Span = z.object({ from: z.number(), to: z.number(), dir: z.enum(['cw', 'ccw']) });

export const TierSchema = z.object({
  id: z.string(),
  /** Nível (pavimento) como aparece no ingresso e no mapa de orientação do estádio. */
  level: z.string(),
  label: z.string(),
  /** Borda frontal: um contorno próprio ou o contorno de outro anel deslocado para fora. */
  front: z.union([
    z.object({ shape: ShapeSchema }),
    z.object({ offsetFrom: z.string(), offset: z.number() }),
  ]),
  /** Faixa angular ocupada pelo anel (ausente = volta inteira). */
  span: Span.optional(),
  /** Altura (m) do piso da primeira fileira. */
  frontHeight: z.number(),
  /** Mureta/guarda-corpo à frente da primeira fileira (m). */
  frontWall: z.number().min(0),
  rows: z.number().int().positive(),
  /** Profundidade do degrau (m) e altura do espelho (m): a inclinação sai dos dois. */
  rowDepth: z.number().positive(),
  riser: z.number().positive(),
  /** Corredores horizontais: depois da fileira `afterRow` (1 = primeira), largura em m. */
  aisles: z.array(z.object({ afterRow: z.number().int().positive(), width: z.number().positive() })),
  /** Distância do fundo do anel à cobertura/estrutura acima (m): define o vão sob a laje. */
  backWall: z.number().min(0),
  ...Provenance,
});

export const SeatingRuleSchema = z.enum(['assentoMarcado', 'setorLivre']);

export const SectorSchema = z.object({
  /** O mesmo id do setor no mapa de orientação do estádio (StadiumService). */
  id: z.string(),
  name: z.string(),
  /** Nome curto como aparece no ingresso. */
  ticketName: z.string(),
  side: z.string(),
  level: z.string(),
  kind: z.enum(['arquibancada', 'premium', 'camarote', 'cativa', 'imprensa']),
  seatingRule: SeatingRuleSchema,
  /** false: não vende ao torcedor da casa (cativas, imprensa) ou fica de fora por padrão. */
  purchasable: z.boolean(),
  requiresBiometry: z.boolean(),
  /** Liga ao `sectorId` da tabela de preços da compra (SECTOR_OFFERS). */
  commerceSectorId: z.string().optional(),
  gates: z.array(z.string()),
  ramps: z.array(z.string()),
  /** Serviços extras somáveis ao ingresso (ex.: 'espaco-fla-plus'). */
  extras: z.array(z.string()),
  ...Provenance,
});

export const SeatKindSchema = z.enum(['cadeirante', 'acompanhanteCadeirante', 'obeso', 'acompanhanteObeso']);

export const BlockSchema = z.object({
  /** Único na especificação (um bloco do manual dividido entre setores vira duas partes). */
  id: z.string(),
  /** Como aparece no ingresso ("104"). */
  label: z.string(),
  tierId: z.string(),
  sectorId: z.string(),
  span: Span,
  /** Total de lugares do bloco (inclui especiais). */
  seats: z.number().int().positive(),
  /** Lugares especiais (contagem; a posição é gerada na primeira e na última fileira). */
  special: z.partialRecord(SeatKindSchema, z.number().int().min(0)),
  /** Escada depois do bloco, no sentido da numeração (m; 0 = sem escada). */
  stairsAfter: z.number().min(0),
  numbering: z.object({
    /** Letras de A a Z e depois AA a ZZ, a partir da frente (fileira A junto ao campo). */
    rows: z.enum(['letras', 'numeros']),
    /** Sentido dos números das cadeiras, visto de quem está sentado olhando o campo. */
    seats: z.enum(['esquerdaParaDireita', 'direitaParaEsquerda']),
    start: z.number().int().min(0),
  }),
  /** Vomitórios: entrada pela fileira `row` (cadeiras dessa e da fileira seguinte somem na largura). */
  vomitories: z.array(
    z.object({ at: z.number().min(0).max(1), row: z.number().int().positive(), width: z.number().positive() })
  ),
  ...Provenance,
});

export const BoxSchema = z.object({
  id: z.string(),
  label: z.string(),
  sectorId: z.string(),
  level: z.string(),
  span: Span,
  /** Recuo da frente do camarote em relação à borda frontal do anel de referência (m). */
  ring: z.object({ tierId: z.string(), offset: z.number(), depth: z.number().positive() }),
  floor: z.number(),
  height: z.number().positive(),
  /** Lugares (0 = espaço sem lotação publicada, fora da venda). */
  capacity: z.number().int().min(0),
  kind: z.enum(['camarote', 'tribuna', 'lounge']),
  ...Provenance,
});

export const StadiumSpecSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  name: z.string(),
  city: z.string(),
  /** Capacidade total do estádio e lugares liberados para eventos. */
  capacity: z.number().int().positive(),
  /** Rumo (graus a partir do norte verdadeiro) do eixo +u, para o sol e a orientação. */
  bearing: z.number(),
  latitude: z.number(),
  longitude: z.number(),
  /** Nome de cada lado na língua do estádio, pelo ângulo central. */
  sides: z.array(z.object({ id: z.string(), name: z.string(), from: z.number(), to: z.number() })),
  pitch: z.object({
    length: z.number().positive(),
    width: z.number().positive(),
    /** Faixa de grama além das linhas (m). */
    runoff: z.object({ ends: z.number().min(0), sides: z.number().min(0) }),
    /** Faixas de corte ao longo do comprimento. */
    stripes: z.number().int().positive(),
    goal: z.object({
      width: z.number().positive(),
      height: z.number().positive(),
      depth: z.number().positive(),
    }),
    benches: z.array(z.object({ u: z.number(), v: z.number(), length: z.number().positive() })),
    /**
     * Túnel de entrada dos jogadores: boca na parede da frente da arquibancada (u, v em metros),
     * largura e de onde veio. Marcado na vista do lugar para orientar quem compra.
     */
    tunnel: z
      .object({ u: z.number(), v: z.number(), width: z.number().positive(), ...Provenance })
      .optional(),
    ...Provenance,
  }),
  /** Borda frontal da arquibancada inferior (parede do fosso / placas). */
  bowlFront: z.object({ shape: ShapeSchema, ...Provenance }),
  /** Fachada externa. */
  facade: z.object({ shape: ShapeSchema, height: z.number().positive(), ...Provenance }),
  tiers: z.array(TierSchema).min(1),
  sectors: z.array(SectorSchema).min(1),
  blocks: z.array(BlockSchema),
  boxes: z.array(BoxSchema),
  seat: z.object({
    width: z.number().positive(),
    depth: z.number().positive(),
    backHeight: z.number().positive(),
    /** Cores reais das cadeiras e o peso de cada uma por faixa de profundidade do anel. */
    palette: z.array(z.object({ color: z.string(), name: z.string() })).min(1),
    /** Para cada anel: pesos da paleta da frente (t = 0) ao fundo (t = 1). */
    mix: z.record(z.string(), z.object({ front: z.array(z.number()), back: z.array(z.number()) })),
    ...Provenance,
  }),
  /** Cobertura real (opcional; ligada ou não na cena da vista do lugar por `scene.roof`). */
  roof: z
    .object({
      /** Abertura central (contorno interno da membrana). */
      inner: ShapeSchema,
      /** Borda externa (anel de compressão). */
      outer: ShapeSchema,
      /** Altura da borda externa e da interna (m). */
      outerHeight: z.number().positive(),
      innerHeight: z.number().positive(),
      ribs: z.number().int().min(0),
      membrane: z.object({ color: z.string(), translucency: z.number().min(0).max(1) }),
      ...Provenance,
    })
    .optional(),
  /**
   * Acabamento do topo da arquibancada na cena de compra: anel branco fino acompanhando o fundo
   * dos anéis e fachada externa baixa descendo até o chão (o estádio não parece cortado).
   */
  rim: z.object({
    width: z.number().positive(),
    color: z.string(),
    /** Fachada externa: inclinação para fora (m de recuo por m de altura) e pilastras. */
    exterior: z.object({ color: z.string(), batter: z.number().min(0), pilasters: z.number().int().min(0) }),
    ...Provenance,
  }),
  /** O que entra na cena de compra. Cobertura e entorno ficam desligados (a arquibancada aberta). */
  scene: z.object({ roof: z.boolean(), surroundings: z.boolean() }),
  columns: z.object({
    count: z.number().int().min(0),
    startAngle: z.number(),
    width: z.number(),
    depth: z.number(),
    ...Provenance,
  }),
  ledBoards: z.object({ offset: z.number(), height: z.number().positive(), ...Provenance }),
  floodlights: z.object({ count: z.number().int().min(0), ...Provenance }),
  /** Telões: posição angular e tamanho, presos sob a cobertura. */
  screens: z.array(z.object({ angle: z.number(), width: z.number(), height: z.number(), ...Provenance })),
  gates: z.array(z.object({ id: z.string(), name: z.string(), angle: z.number(), ...Provenance })),
  /** Divisões do setor visitante: escolhidas por partida. */
  visitorPresets: z.record(z.string(), z.object({ label: z.string(), sectorIds: z.array(z.string()) })),
  defaultVisitorPreset: z.string(),
});

export type StadiumSpecInput = z.input<typeof StadiumSpecSchema>;

/** Valida e devolve a especificação, com erros legíveis. Confere também as referências cruzadas. */
export function parseStadiumSpec(data: unknown) {
  const spec = StadiumSpecSchema.parse(data);
  const tiers = new Set(spec.tiers.map((t) => t.id));
  const sectors = new Set(spec.sectors.map((s) => s.id));
  const problems: string[] = [];
  for (const t of spec.tiers)
    if ('offsetFrom' in t.front && !tiers.has(t.front.offsetFrom))
      problems.push(`anel ${t.id}: offsetFrom desconhecido`);
  for (const b of spec.blocks) {
    if (!tiers.has(b.tierId)) problems.push(`bloco ${b.id}: anel ${b.tierId} desconhecido`);
    if (!sectors.has(b.sectorId)) problems.push(`bloco ${b.id}: setor ${b.sectorId} desconhecido`);
  }
  for (const x of spec.boxes)
    if (!sectors.has(x.sectorId)) problems.push(`camarote ${x.id}: setor desconhecido`);
  for (const [k, p] of Object.entries(spec.visitorPresets))
    for (const s of p.sectorIds)
      if (!sectors.has(s)) problems.push(`visitante ${k}: setor ${s} desconhecido`);
  if (!spec.visitorPresets[spec.defaultVisitorPreset]) problems.push('defaultVisitorPreset desconhecido');
  const ids = spec.blocks.map((b) => b.id);
  if (new Set(ids).size !== ids.length) problems.push('ids de bloco repetidos');
  for (const s of spec.sectors)
    if (
      s.seatingRule === 'assentoMarcado' &&
      !spec.blocks.some((b) => b.sectorId === s.id) &&
      s.kind !== 'camarote'
    )
      problems.push(`setor ${s.id}: assento marcado sem blocos`);
  if (problems.length) throw new Error(`Especificação ${spec.id} inválida:\n- ${problems.join('\n- ')}`);
  return spec;
}
