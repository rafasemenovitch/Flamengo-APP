/**
 * Loja: catálogo gerado da Loja Oficial (tools/loja/) e carrinho com cupom de sócio e frete
 * demonstrativos; a finalização só fecha com pagamento aprovado.
 */
import { CATALOG } from '@/data/store/catalog';
import { createMockStoreService, membershipDemo, MEMBER_STORE_DISCOUNT_PCT } from '@/services/mock/commerce';
import { demoMember } from '@/services/mock/demoScenario';
import { createMockGamificationService } from '@/services/mock/gamification';
import type { PaymentResult } from '@/types/payments';

const approved: PaymentResult = { id: 'PAG-1', status: 'approved', amount: 1, methodLabel: 'Visa •••• 4242', createdAt: '', isDemo: true };

/** Um produto com estoque, com ou sem tamanho de escolha. */
const withSize = CATALOG.find((p) => p.sizes.some((s) => s.label !== 'UN' && s.available))!;
const sizeOf = (p = withSize) => p.sizes.find((s) => s.available)!.label;

describe('catálogo da Loja Oficial', () => {
  it('só produtos com estoque, preço, foto do servidor da loja e página oficial', () => {
    expect(CATALOG.length).toBeGreaterThan(50);
    for (const p of CATALOG) {
      expect(p.price).toBeGreaterThan(0);
      expect(p.images.length).toBeGreaterThan(0);
      for (const u of p.images) expect(u).toMatch(/^https:\/\/lojaflamengo\.vteximg\.com\.br\/arquivos\/ids\/\d+\//);
      expect(p.url).toMatch(/^https:\/\/www\.flamengo\.com\.br\/loja\/.+\/p$/);
      if (p.listPrice) expect(p.listPrice).toBeGreaterThan(p.price);
      expect(p.sizes.some((s) => s.available)).toBe(true);
    }
  });

  it('as seções do app cobrem o catálogo', () => {
    const sections = new Set(CATALOG.map((p) => p.section));
    for (const s of sections) expect(['mantos', 'roupas', 'infantil', 'bones', 'acessorios']).toContain(s);
  });
});

describe('carrinho', () => {
  const store = createMockStoreService();

  beforeEach(async () => {
    demoMember.set(true);
    membershipDemo.setOverdue(false);
    await store.clearCart();
  });

  it('soma itens e aplica o cupom de sócio em dia', async () => {
    const cart = await store.addToCart(withSize.id, sizeOf(), 2);
    expect(cart.subtotal).toBeCloseTo(withSize.price * 2);
    expect(cart.memberDiscount).toBeCloseTo((cart.subtotal * MEMBER_STORE_DISCOUNT_PCT) / 100, 1);
    expect(cart.total).toBeCloseTo(cart.subtotal - cart.memberDiscount + cart.shipping);
  });

  it('sem cupom para quem não é sócio ou está com a mensalidade em aberto', async () => {
    membershipDemo.setOverdue(true);
    expect((await store.addToCart(withSize.id, sizeOf())).memberDiscount).toBe(0);
    membershipDemo.setOverdue(false);
    demoMember.set(false);
    expect((await store.getCart()).memberDiscount).toBe(0);
  });

  it('não aceita tamanho esgotado', async () => {
    const p = CATALOG.find((x) => x.sizes.some((s) => !s.available));
    if (!p) return;
    const out = p.sizes.find((s) => !s.available)!.label;
    await expect(store.addToCart(p.id, out)).rejects.toThrow(/esgotado/);
  });

  it('mesma peça em tamanhos diferentes vira linhas separadas', async () => {
    const sizes = withSize.sizes.filter((s) => s.available);
    if (sizes.length < 2) return;
    await store.addToCart(withSize.id, sizes[0]!.label);
    const cart = await store.addToCart(withSize.id, sizes[1]!.label);
    expect(cart.items).toHaveLength(2);
  });

  it('fecha o pedido só com pagamento aprovado e esvazia o carrinho', async () => {
    await store.addToCart(withSize.id, sizeOf());
    await expect(store.checkout({ payment: { ...approved, status: 'declined' } })).rejects.toThrow(/não aprovado/);
    const order = await store.checkout({ payment: approved });
    expect(order.isDemo).toBe(true);
    expect(order.paidWith).toBe('Visa •••• 4242');
    expect((await store.getCart()).items).toHaveLength(0);
  });

  it('não finaliza carrinho vazio', async () => {
    await expect(store.checkout()).rejects.toThrow('Carrinho vazio');
  });
});

describe('pé quente (mock)', () => {
  it('conta vitórias seguidas nos jogos do Passaporte', async () => {
    const p = await createMockGamificationService().getProgress();
    expect(p.luckyStreak).toBe(3);
    expect(p.bestLuckyStreak).toBe(4);
    expect(p.luckyFriends.some((f) => f.streak > p.luckyStreak)).toBe(true);
  });
});
