/**
 * Mapa de compra em modo demonstração (DemoSeatMapAdapter): preços pelo plano, estádio sem mapa,
 * reserva de 10 minutos e compra simulada que grava o lugar na carteira.
 */
import { seatMapDemo } from '@/services/mock/seatmapDemo';
import { demoMember } from '@/services/mock/demoScenario';
import { createMockMatchesService } from '@/services/mock/matches';
import { createMockTicketsService } from '@/services/mock/tickets';
import { createDemoSeatMapService } from '@/services/seatmap/DemoSeatMapAdapter';
import { StadiumLayout } from '@/services/seatmap/layout';
import { seatState } from '@/services/seatmap/occupancy';
import { HOLD_MINUTES } from '@/services/seatmap/SeatMapService';

jest.setTimeout(20000);

const HOME = 'm-bra-33'; // Flamengo × Palmeiras, no Maracanã
const AWAY = 'm-bra-30'; // fora de casa

function setup() {
  const matches = createMockMatchesService();
  const tickets = createMockTicketsService();
  return { tickets, seatmap: createDemoSeatMapService({ matches, tickets }) };
}

/** Uma cadeira livre de um bloco do setor. */
async function freeSeat(seatmap: ReturnType<typeof setup>['seatmap'], sectorId: string) {
  const data = await seatmap.getMatchSeatMap(HOME);
  const layout = new StadiumLayout(data.spec);
  for (const b of data.spec.blocks.filter((x) => x.sectorId === sectorId))
    for (const s of layout.seats(b)) if (seatState(layout, data.availability, data.spec, s.id) === 0) return { data, seat: s, block: b };
  throw new Error('sem cadeira livre');
}

afterEach(() => {
  jest.restoreAllMocks();
  demoMember.set(true);
  seatMapDemo.set({ planId: null, scenario: 'normal', soldOutSector: null });
});

describe('mapa de compra (demonstração)', () => {
  it('traz a vizinhança do estádio e nada de luz de noite', async () => {
    const { seatmap } = setup();
    const data = await seatmap.getMatchSeatMap(HOME);
    expect(data.surroundings?.trees.length).toBeGreaterThan(0);
    expect(data).not.toHaveProperty('lighting');
  });

  it('preço do plano do sócio; quem não é sócio paga a inteira', async () => {
    const { seatmap } = setup();
    seatMapDemo.set({ planId: 'plan-maraca-2' });
    demoMember.set(true);
    const socio = (await seatmap.getMatchSeatMap(HOME)).prices['oeste-inferior']!;
    expect(socio.plan).toBe(70);
    expect(socio.full).toBe(200);
    demoMember.set(false);
    const avulso = (await seatmap.getMatchSeatMap(HOME)).prices['oeste-inferior']!;
    expect(avulso.plan).toBe(200);
    expect(avulso.planName).toBeNull();
  });

  it('a ocupação de cada bloco chega ao app como lista (a cópia de rede da demonstração não a estraga)', async () => {
    const { seatmap } = setup();
    const data = await seatmap.getMatchSeatMap(HOME);
    const b = data.spec.blocks.find((x) => x.id === '104')!;
    const st = data.availability.blocks[b.id]!;
    expect(st.length).toBe(b.seats);
    let free = 0;
    for (let i = 0; i < st.length; i++) if (st[i] === 0) free++;
    expect(free).toBeGreaterThan(0);
  });

  it('"Atualizar lugares" traz a ocupação de agora: outros compraram e nada vendido volta a ficar livre', async () => {
    const { seatmap } = setup();
    const before = await seatmap.getMatchSeatMap(HOME);
    const after = await seatmap.getMatchSeatMap(HOME, { refresh: true });
    const free = (m: typeof before) => Object.values(m.availability.sectors).reduce((n, x) => n + (x?.free ?? 0), 0);
    expect(free(after)).toBeLessThan(free(before));
    for (const [id, st] of Object.entries(before.availability.blocks)) {
      const now = after.availability.blocks[id]!;
      for (let i = 0; i < st.length; i++) if (st[i] !== 0) expect(now[i]).not.toBe(0);
    }
  });

  it('jogo fora de casa não tem mapa (o app volta para a compra antiga)', async () => {
    const { seatmap } = setup();
    await expect(seatmap.getMatchSeatMap(AWAY)).rejects.toMatchObject({ name: 'SeatMapUnavailableError' });
  });

  it('reserva por 10 minutos e a compra grava bloco, fila e cadeira na carteira', async () => {
    const { seatmap, tickets } = setup();
    const { seat, block } = await freeSeat(seatmap, 'oeste-inferior');
    const hold = await seatmap.holdSeats(HOME, 'oeste-inferior', [seat.id], 1);
    const minutes = (Date.parse(hold.expiresAt) - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(HOLD_MINUTES - 0.1);
    expect(minutes).toBeLessThanOrEqual(HOLD_MINUTES);

    const before = (await tickets.getWallet()).length;
    await seatmap.confirmPurchase(hold.id, { type: 'member', espacoFlaPlus: false });
    const wallet = await tickets.getWallet();
    expect(wallet.length).toBe(before + 1);
    expect(wallet.some((t) => t.seat === `Bloco ${block.label} · Fila ${seat.row} · Cadeira ${seat.number}`)).toBe(true);

    // o lugar comprado sai da venda nesta partida
    await expect(seatmap.holdSeats(HOME, 'oeste-inferior', [seat.id], 1)).rejects.toThrow(/vendido/);
  });

  it('reserva vencida não compra', async () => {
    const { seatmap } = setup();
    const { seat } = await freeSeat(seatmap, 'oeste-inferior');
    const hold = await seatmap.holdSeats(HOME, 'oeste-inferior', [seat.id], 1);
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + (HOLD_MINUTES + 1) * 60000);
    await expect(seatmap.confirmPurchase(hold.id, { type: 'member', espacoFlaPlus: false })).rejects.toThrow(/expirou/);
  });
});
