/**
 * Sócio-Torcedor (demonstração): cada plano tem frase, três números e benefícios explicados; os
 * cupons não têm código de verdade; trocar de plano muda a carteirinha e o preço dos ingressos.
 */
import { MEMBER_COUPONS, MEMBERSHIP_PLANS } from '@/data/demo/commerce';
import { createMockMembershipService } from '@/services/mock/commerce';
import { createMockMatchesService } from '@/services/mock/matches';
import { demoMember } from '@/services/mock/demoScenario';
import { seatMapDemo } from '@/services/mock/seatmapDemo';
import { createMockTicketsService } from '@/services/mock/tickets';
import { createDemoSeatMapService } from '@/services/seatmap/DemoSeatMapAdapter';

jest.setTimeout(20000);

afterEach(() => {
  demoMember.set(true);
  seatMapDemo.set({ planId: null });
});

describe('Sócio-Torcedor', () => {
  it('cada plano se apresenta em uma frase, três números e benefícios explicados', () => {
    for (const p of MEMBERSHIP_PLANS) {
      expect(p.tagline.length).toBeLessThanOrEqual(45);
      expect(p.facts).toHaveLength(3);
      for (const f of p.facts) expect(f.value.length).toBeLessThanOrEqual(4);
      expect(p.details.length).toBeGreaterThanOrEqual(4);
      // o desconto do número é o mesmo do plano
      if (p.ticketDiscountPct) expect(p.facts[0]!.value).toBe(`${p.ticketDiscountPct}%`);
    }
  });

  it('cupons de parceiros são genéricos (sem marca)', () => {
    for (const c of MEMBER_COUPONS) expect(c.isDemo).toBe(true);
  });

  it('trocar de plano muda a carteirinha e o preço do ingresso no mapa de compra', async () => {
    const membership = createMockMembershipService();
    const seatmap = createDemoSeatMapService({ matches: createMockMatchesService(), tickets: createMockTicketsService() });
    const before = (await seatmap.getMatchSeatMap('m-bra-33')).prices['oeste-inferior']!.plan;
    const m = await membership.changePlan('plan-maraca-1');
    expect(m.planId).toBe('plan-maraca-1');
    expect((await membership.getMembership())!.planId).toBe('plan-maraca-1');
    const after = (await seatmap.getMatchSeatMap('m-bra-33')).prices['oeste-inferior']!.plan;
    expect(after).toBeLessThan(before);
  });

  it('quem não é sócio vira sócio ao assinar', async () => {
    const membership = createMockMembershipService();
    demoMember.set(false);
    expect(await membership.getMembership()).toBeNull();
    expect(await membership.getCoupons()).toEqual([]);
    await membership.changePlan('plan-sem-fronteiras');
    expect((await membership.getMembership())!.planId).toBe('plan-sem-fronteiras');
  });
});
