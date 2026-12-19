import { demoMember } from './demoScenario';
import { seatMapDemo } from './seatmapDemo';
import { BENEFITS, MEMBER_COUPONS, MEMBERSHIP_PLANS, MEMBERSHIP_PROGRAM } from '@/data/demo/commerce';
import { CATALOG, CATALOG_READ_AT } from '@/data/store/catalog';
import { DEMO_MEMBERSHIP } from '@/data/demo/fan';
import type { MembershipService, StoreService } from '@/services/adapters';
import type { Cart, CartItem, Membership, MembershipBilling } from '@/types/commerce';
import { cardLabel, createMockPaymentsService } from './payments';
import type { PaymentsService } from '@/services/adapters/PaymentsService';
import { delay, newId, NotFoundError } from './utils';

/** Frete e cupom de sócio são demonstrativos (a Loja Oficial calcula o frete pelo CEP). */
const FREE_SHIPPING_FROM = 299;
const SHIPPING = 24.9;
export const MEMBER_STORE_DISCOUNT_PCT = 15;

let cartItems: CartItem[] = [];

const round2 = (n: number) => Math.round(n * 100) / 100;
const findProduct = (id: string) => CATALOG.find((p) => p.id === id);

function buildCart(): Cart {
  const items = cartItems
    .filter((ci) => findProduct(ci.productId))
    .map((ci) => {
      const product = findProduct(ci.productId)!;
      return { ...ci, product, lineTotal: round2(product.price * ci.quantity) };
    });
  const subtotal = round2(items.reduce((s, i) => s + i.lineTotal, 0));
  // cupom de sócio (demonstrativo): só para sócio em dia
  const memberDiscount = demoMember.get() && !membershipDemo.isOverdue() ? round2((subtotal * MEMBER_STORE_DISCOUNT_PCT) / 100) : 0;
  const shipping = subtotal === 0 || subtotal - memberDiscount >= FREE_SHIPPING_FROM ? 0 : SHIPPING;
  return { items, subtotal, memberDiscount, shipping, total: round2(subtotal - memberDiscount + shipping) };
}

const sameLine = (a: CartItem, productId: string, size?: string) => a.productId === productId && a.size === size;

export function createMockStoreService(): StoreService {
  return {
    getProducts: async (category) => delay(CATALOG.filter((p) => !category || p.section === category), 200),
    getProduct: async (id) => {
      const p = findProduct(id);
      if (!p) throw new NotFoundError('Produto', id);
      return delay(p, 150);
    },
    getCatalogDate: async () => CATALOG_READ_AT,
    getCart: async () => delay(buildCart(), 150),
    async addToCart(productId, size, quantity = 1) {
      const p = findProduct(productId);
      if (!p) throw new NotFoundError('Produto', productId);
      if (size && !p.sizes.some((s) => s.label === size && s.available)) throw new Error('Tamanho esgotado');
      const existing = cartItems.find((i) => sameLine(i, productId, size));
      if (existing) existing.quantity += quantity;
      else cartItems.push({ productId, size, quantity });
      return delay(buildCart(), 200);
    },
    async updateQuantity(productId, size, quantity) {
      cartItems = cartItems.map((i) => (sameLine(i, productId, size) ? { ...i, quantity } : i)).filter((i) => i.quantity > 0);
      return delay(buildCart(), 150);
    },
    async clearCart() {
      cartItems = [];
      return delay(buildCart(), 100);
    },
    /** Fecha o pedido simulado. Com pagamento, só aceita aprovado. */
    async checkout(input) {
      const cart = buildCart();
      if (cart.items.length === 0) throw new Error('Carrinho vazio.');
      if (input?.payment && input.payment.status !== 'approved') throw new Error('Pagamento não aprovado.');
      cartItems = [];
      return delay(
        { orderId: newId('DEMO'), total: cart.total, paidWith: input?.payment?.methodLabel, createdAt: new Date().toISOString(), isDemo: true as const },
        600
      );
    },
  };
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DUE_DAY = 5;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Listener = (overdue: boolean) => void;
/** Na versão web (prints), `?mensalidade=atrasada` abre com a mensalidade vencida. */
let overdue = typeof window !== 'undefined' && typeof window.location?.search === 'string' && window.location.search.includes('mensalidade=atrasada');
let billingCardId: string | null = 'card-demo';
const overdueListeners = new Set<Listener>();

/** Painel de demonstração: liga e desliga a mensalidade atrasada. */
export const membershipDemo = {
  isOverdue: () => overdue,
  setOverdue(next: boolean) {
    overdue = next;
    overdueListeners.forEach((l) => l(next));
  },
  subscribe(l: Listener) {
    overdueListeners.add(l);
    return () => {
      overdueListeners.delete(l);
    };
  },
};

/**
 * O plano do torcedor de demonstração mora no mesmo lugar que o mapa de compra lê
 * (`seatMapDemo.planId`): trocar de plano aqui muda o preço dos ingressos lá.
 */
async function currentMembership(payments: PaymentsService): Promise<Membership | null> {
  if (!demoMember.get()) return null;
  const planId = seatMapDemo.get().planId ?? DEMO_MEMBERSHIP.planId;
  const plan = MEMBERSHIP_PLANS.find((p) => p.id === planId)!;
  const cards = await payments.getCards();
  const card = cards.find((c) => c.id === billingCardId) ?? cards.find((c) => c.isDefault) ?? null;
  const now = new Date();
  const thisDue = new Date(now.getFullYear(), now.getMonth(), DUE_DAY);
  const nextDue = now.getDate() < DUE_DAY ? thisDue : new Date(now.getFullYear(), now.getMonth() + 1, DUE_DAY);
  const lastDue = now.getDate() < DUE_DAY ? new Date(now.getFullYear(), now.getMonth() - 1, DUE_DAY) : thisDue;
  const billing: MembershipBilling = {
    amount: plan.monthlyPrice,
    dueDay: DUE_DAY,
    nextDue: iso(nextDue),
    cardId: card?.id ?? null,
    cardLabel: card ? cardLabel(card) : null,
    overdue: overdue ? { label: `Mensalidade de ${MONTHS[lastDue.getMonth()]}`, amount: plan.monthlyPrice, dueDate: iso(lastDue) } : null,
  };
  return { ...DEMO_MEMBERSHIP, planId, status: overdue ? 'pending' : 'active', billing };
}

export function createMockMembershipService(payments: PaymentsService = createMockPaymentsService()): MembershipService {
  return {
    getPlans: async () => delay(MEMBERSHIP_PLANS),
    getMembership: async () => delay(await currentMembership(payments)),
    getBenefits: async () => delay(BENEFITS),
    getProgramInfo: async () => delay(MEMBERSHIP_PROGRAM, 100),
    getCoupons: async () => delay(demoMember.get() && !overdue ? MEMBER_COUPONS : []),
    async changePlan(planId) {
      if (!MEMBERSHIP_PLANS.some((p) => p.id === planId)) throw new NotFoundError('Plano', planId);
      seatMapDemo.set({ planId });
      demoMember.set(true);
      return delay((await currentMembership(payments))!, 600);
    },
    async payDues(choice) {
      const m = await currentMembership(payments);
      if (!m?.billing?.overdue) throw new Error('Nenhuma mensalidade em aberto');
      const r = await payments.pay({ amount: m.billing.overdue.amount, description: m.billing.overdue.label, purpose: 'mensalidade', choice });
      // Pix fica pendente até confirmPixDues
      if (r.status === 'approved') membershipDemo.setOverdue(false);
      return r;
    },
    async confirmPixDues(paymentId) {
      const r = await payments.checkPix(paymentId);
      if (r.status === 'approved') membershipDemo.setOverdue(false);
      return r;
    },
    async setBillingCard(cardId) {
      billingCardId = cardId;
      return delay((await currentMembership(payments))!, 200);
    },
  };
}
