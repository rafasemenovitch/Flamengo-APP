/**
 * Mapa de compra em modo demonstração: especificação gerada do estádio, ocupação determinística
 * por partida, preços de 2026 por plano, reserva de 10 minutos em memória e compra simulada que
 * grava o ingresso, com o lugar, na carteira que já existe (TicketsService).
 */
import { BOX_PRICE_PER_PERSON, CLASSIC_OPPONENTS, ESPACO_FLA_PLUS, PLAN_COLUMN, SEATMAP_PRICES } from '@/data/demo/seatmapPrices';
import { DEMO_MEMBERSHIP } from '@/data/demo/fan';
import { MEMBERSHIP_PLANS } from '@/data/demo/commerce';
import type { MatchesService, TicketsService } from '@/services/adapters';
import { demoMember } from '@/services/mock/demoScenario';
import { seatMapDemo } from '@/services/mock/seatmapDemo';
import { delay, newId, NotFoundError } from '@/services/mock/utils';

import { specs as SPECS, surroundings as SURROUNDINGS } from './generated';
import { StadiumLayout } from './layout';
import { applyTaken, generateAvailability, seatState } from './occupancy';
import { HOLD_MINUTES, SeatMapUnavailableError, type Hold, type MatchSeatMap, type SaleState, type SeatMapService, type SectorPrice } from './SeatMapService';
import type { StadiumSpec } from './types';

const layouts = new Map<string, StadiumLayout>();
const layoutOf = (spec: StadiumSpec) => {
  let l = layouts.get(spec.id);
  if (!l) layouts.set(spec.id, (l = new StadiumLayout(spec)));
  return l;
};

export function createDemoSeatMapService(deps: { matches: MatchesService; tickets: TicketsService }): SeatMapService {
  const holds = new Map<string, Hold>();
  /** Lugares comprados nesta sessão, por partida (por este torcedor e pelos "outros" simulados). */
  const taken = new Map<string, Set<string>>();
  /** Quantas vezes o torcedor atualizou cada partida (semente das vendas simuladas). */
  const refreshes = new Map<string, number>();

  /**
   * Demonstração de "Atualizar lugares": a cada atualização, outros torcedores compram alguns
   * lugares livres dos setores de lugar marcado (~1% em cada bloco, determinístico pela contagem).
   * Com a bilheteria de verdade, a ocupação nova vem do servidor.
   */
  async function othersBuy(matchId: string) {
    const n = (refreshes.get(matchId) ?? 0) + 1;
    refreshes.set(matchId, n);
    const data = await load(matchId);
    const layout = layoutOf(data.spec);
    const set = taken.get(matchId) ?? new Set<string>();
    const marked = new Set(data.spec.sectors.filter((s) => s.seatingRule === 'assentoMarcado' && data.sectorStates[s.id] === 0).map((s) => s.id));
    for (const b of data.spec.blocks.filter((x) => marked.has(x.sectorId))) {
      const st = data.availability.blocks[b.id]!;
      layout.seats(b).forEach((seat, i) => {
        if (st[i] !== 0) return;
        let h = n * 2654435761;
        for (const ch of seat.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
        if (((h >>> 0) % 1000) < 10) set.add(seat.id);
      });
    }
    taken.set(matchId, set);
  }

  const planPrice = (commerceId: string | undefined, sectorKind: string): SectorPrice => {
    const member = demoMember.get();
    const planId = seatMapDemo.get().planId ?? DEMO_MEMBERSHIP.planId;
    const plan = MEMBERSHIP_PLANS.find((p) => p.id === planId);
    const row = commerceId ? SEATMAP_PRICES[commerceId] : undefined;
    if (!row) {
      const box = sectorKind === 'camarote' ? BOX_PRICE_PER_PERSON : 0;
      return { plan: box, full: box, half: box, planName: member ? (plan?.name ?? null) : null };
    }
    const col = PLAN_COLUMN[planId] ?? 'full';
    return { plan: member ? row[col] : row.full, full: row.full, half: row.half, planName: member ? (plan?.name ?? null) : null };
  };

  async function load(matchId: string): Promise<MatchSeatMap> {
    const match = await deps.matches.getMatch(matchId);
    const spec = SPECS[match.venue.id];
    if (!spec) throw new SeatMapUnavailableError(match.venue.name);
    const layout = layoutOf(spec);
    const demo = seatMapDemo.get();
    const opponent = match.homeTeam.name.includes('Flamengo') ? match.awayTeam.name : match.homeTeam.name;
    const classic = CLASSIC_OPPONENTS.some((c) => opponent.includes(c));
    const soldOut = demo.soldOutSector ? [demo.soldOutSector] : [];
    const occupancy = { matchId, scenario: demo.scenario, soldOut, classic, taken: [...(taken.get(matchId) ?? [])] };
    const computed = applyTaken(spec, layout, generateAvailability(spec, layout, occupancy), occupancy.taken);
    // a cópia de "rede" do modo demonstração (JSON) transformaria Uint8Array em objeto sem tamanho:
    // a ocupação de cada bloco sai como lista comum (o índice continua sendo o da cadeira no layout)
    const availability = {
      ...computed,
      blocks: Object.fromEntries(Object.entries(computed.blocks).map(([k, v]) => [k, Array.from(v)])) as unknown as typeof computed.blocks,
    };
    // visitante: Sul inteiro em clássico; senão, Sul níveis 2 e 5
    const visitor = new Set(spec.visitorPresets[classic ? 'sul-inteiro' : spec.defaultVisitorPreset]?.sectorIds ?? []);
    const sectorStates: Record<string, SaleState> = {};
    const prices: Record<string, SectorPrice> = {};
    for (const s of spec.sectors) {
      const free = availability.sectors[s.id]?.free;
      sectorStates[s.id] = !s.purchasable || visitor.has(s.id) ? 1 : soldOut.includes(s.id) || free === 0 ? 2 : 0;
      prices[s.id] = planPrice(s.commerceSectorId ?? (SEATMAP_PRICES[s.id] ? s.id : undefined), s.kind);
    }
    const boxPrices: Record<string, number> = {};
    for (const bx of spec.boxes) boxPrices[bx.id] = bx.capacity * BOX_PRICE_PER_PERSON;
    return {
      spec,
      occupancy,
      availability,
      sectorStates,
      visitorSectors: [...visitor],
      prices,
      boxPrices,
      espacoFlaPlus: demoMember.get() ? ESPACO_FLA_PLUS.member : ESPACO_FLA_PLUS.full,
      surroundings: SURROUNDINGS[match.venue.id],
    };
  }

  return {
    getMatchSeatMap: async (matchId, options) => {
      if (options?.refresh) await othersBuy(matchId);
      return delay(await load(matchId), 250);
    },

    async holdSeats(matchId, sectorId, seatIds, quantity, boxId) {
      const data = await load(matchId);
      const layout = layoutOf(data.spec);
      for (const id of seatIds)
        if (seatState(layout, data.availability, data.spec, id) !== 0) throw new Error('Esse lugar acabou de ser vendido. Escolha outro.');
      if (boxId && data.availability.boxesSold[boxId]) throw new Error('Camarote esgotado.');
      const hold: Hold = {
        id: newId('hold'),
        matchId,
        sectorId,
        seatIds,
        boxId,
        quantity,
        expiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString(),
      };
      holds.set(hold.id, hold);
      return delay(hold, 400);
    },

    async releaseHold(holdId) {
      holds.delete(holdId);
      await delay(undefined, 80);
    },

    async confirmPurchase(holdId, { type, espacoFlaPlus }) {
      const hold = holds.get(holdId);
      if (!hold) throw new NotFoundError('Reserva', holdId);
      if (Date.parse(hold.expiresAt) < Date.now()) {
        holds.delete(holdId);
        throw new Error('A reserva expirou. Escolha os lugares de novo.');
      }
      const data = await load(hold.matchId);
      const sector = data.spec.sectors.find((s) => s.id === hold.sectorId)!;
      const price = data.prices[sector.id]!;
      const unit = hold.boxId ? BOX_PRICE_PER_PERSON : type === 'full' ? price.full : type === 'half' ? price.half : price.plan;
      const layout = layoutOf(data.spec);
      const labels = hold.seatIds.map((id) => {
        const block = data.spec.blocks.find((b) => b.id === id.slice(0, id.indexOf(':')))!;
        const seat = layout.seats(block).find((s) => s.id === id)!;
        return `Bloco ${block.label} · Fila ${seat.row} · Cadeira ${seat.number}`;
      });
      const box = hold.boxId ? data.spec.boxes.find((b) => b.id === hold.boxId) : undefined;
      const result = await deps.tickets.purchase({
        matchId: hold.matchId,
        sectorId: sector.commerceSectorId ?? sector.id,
        type,
        quantity: hold.quantity,
        unitPrice: unit,
        sectorName: sector.ticketName,
        gate: sector.gates.join(' ou '),
        seats: box ? Array.from({ length: hold.quantity }, () => box.label) : labels.length ? labels : undefined,
        extraPerTicket: espacoFlaPlus ? data.espacoFlaPlus : 0,
      });
      const set = taken.get(hold.matchId) ?? new Set<string>();
      hold.seatIds.forEach((id) => set.add(id));
      taken.set(hold.matchId, set);
      holds.delete(holdId);
      return result;
    },
  };
}
