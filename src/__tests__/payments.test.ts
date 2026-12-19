/**
 * Pagamentos: regras de cartão (bandeira, Luhn, validade, parcelas) e o serviço de demonstração
 * (só guarda bandeira e final; cartão de teste recusado; Pix pendente até confirmar) e a
 * mensalidade do sócio (em aberto → paga → em dia).
 */
import { CardValidationError } from '@/services/adapters/PaymentsService';
import { createMockMembershipService, membershipDemo } from '@/services/mock/commerce';
import { demoMember } from '@/services/mock/demoScenario';
import { createMockPaymentsService, resetDemoPayments } from '@/services/mock/payments';
import { cardBrand, formatCardNumber, installmentOptions, luhn, parseExpiry, validateCard } from '@/services/payments/card';

const NOW = new Date(2026, 11, 19);

describe('regras de cartão', () => {
  it('reconhece a bandeira pelo número', () => {
    expect(cardBrand('4242 4242 4242 4242')).toBe('visa');
    expect(cardBrand('5555 5555 5555 4444')).toBe('mastercard');
    expect(cardBrand('2223 0000 4841 0010')).toBe('mastercard');
    expect(cardBrand('3782 822463 10005')).toBe('amex');
    expect(cardBrand('6362 9700 0045 7013')).toBe('elo');
    expect(cardBrand('6062 8288 8866 6688')).toBe('hipercard');
  });

  it('confere o dígito verificador, a validade e formata enquanto se digita', () => {
    expect(luhn('4242424242424242')).toBe(true);
    expect(luhn('4242424242424241')).toBe(false);
    expect(parseExpiry('12/26', NOW)).toEqual({ month: 12, year: 2026 });
    expect(parseExpiry('11/26', NOW)).toBeNull();
    expect(parseExpiry('13/27', NOW)).toBeNull();
    expect(formatCardNumber('424242424242424299')).toBe('4242 4242 4242 4242');
    expect(formatCardNumber('378282246310005')).toBe('3782 822463 10005');
  });

  it('aponta o campo com erro', () => {
    const e = validateCard({ number: '4242 4242 4242 4241', holder: 'Rafael', expiry: '01/20', cvv: '12' }, NOW);
    expect(Object.keys(e).sort()).toEqual(['cvv', 'expiry', 'holder', 'number']);
    expect(validateCard({ number: '4242 4242 4242 4242', holder: 'Rafael Souza', expiry: '08/30', cvv: '123' }, NOW)).toEqual({});
  });

  it('parcelas sem juros respeitam a parcela mínima (regra da Loja Oficial: acima de R$ 80)', () => {
    expect(installmentOptions(349.99, 10, 80.01).at(-1)).toEqual({ count: 4, value: 87.49 });
    expect(installmentOptions(240, 10, 80.01).length).toBe(2);
    expect(installmentOptions(49.9, 10, 80.01)).toEqual([{ count: 1, value: 49.9 }]);
  });
});

describe('serviço de pagamentos (demonstração)', () => {
  beforeEach(() => resetDemoPayments());

  it('guarda só bandeira, final e validade', async () => {
    const pay = createMockPaymentsService();
    const card = await pay.addCard({ number: '5555 5555 5555 4444', holder: 'Rafael Souza', expiry: '08/30', cvv: '123' }, { makeDefault: true });
    expect(card).toMatchObject({ brand: 'mastercard', last4: '4444', isDefault: true });
    expect(JSON.stringify(card)).not.toContain('5555555555554444');
    const cards = await pay.getCards();
    expect(cards.filter((c) => c.isDefault)).toHaveLength(1);
  });

  it('recusa cartão inválido com o campo errado', async () => {
    const pay = createMockPaymentsService();
    await expect(pay.addCard({ number: '1234', holder: 'X', expiry: '', cvv: '' })).rejects.toBeInstanceOf(CardValidationError);
  });

  it('aprova, recusa o cartão de teste e deixa o Pix pendente até confirmar', async () => {
    const pay = createMockPaymentsService();
    const [demo] = await pay.getCards();
    const ok = await pay.pay({ amount: 100, description: 'x', purpose: 'loja', choice: { kind: 'card', cardId: demo!.id, installments: 2 } });
    expect(ok).toMatchObject({ status: 'approved', methodLabel: 'Visa •••• 4242 em 2x' });
    const bad = await pay.addCard({ number: '4000 0000 0000 0002', holder: 'Rafael Souza', expiry: '08/30', cvv: '123' });
    const no = await pay.pay({ amount: 100, description: 'x', purpose: 'loja', choice: { kind: 'card', cardId: bad.id, installments: 1 } });
    expect(no.status).toBe('declined');
    const pix = await pay.pay({ amount: 100, description: 'x', purpose: 'loja', choice: { kind: 'pix' } });
    expect(pix.status).toBe('pending');
    expect(pix.pix?.code).toMatch(/DEMONSTRATIVO/);
    expect((await pay.checkPix(pix.id)).status).toBe('approved');
  });
});

describe('mensalidade do sócio', () => {
  beforeEach(() => {
    void resetDemoPayments();
    demoMember.set(true);
  });
  afterEach(() => membershipDemo.setOverdue(false));

  it('em dia: próxima cobrança no cartão escolhido', async () => {
    const m = await createMockMembershipService().getMembership();
    expect(m!.status).toBe('active');
    expect(m!.billing).toMatchObject({ dueDay: 5, cardLabel: 'Visa •••• 4242', overdue: null });
  });

  it('em aberto: sem cupons; pagar deixa em dia', async () => {
    membershipDemo.setOverdue(true);
    const svc = createMockMembershipService();
    const m = await svc.getMembership();
    expect(m!.status).toBe('pending');
    expect(m!.billing!.overdue!.amount).toBe(m!.billing!.amount);
    expect(await svc.getCoupons()).toEqual([]);
    const r = await svc.payDues({ kind: 'card', cardId: m!.billing!.cardId!, installments: 1 });
    expect(r.status).toBe('approved');
    expect((await svc.getMembership())!.status).toBe('active');
  });

  it('Pix da mensalidade só deixa em dia depois de confirmado', async () => {
    membershipDemo.setOverdue(true);
    const svc = createMockMembershipService();
    const r = await svc.payDues({ kind: 'pix' });
    expect((await svc.getMembership())!.billing!.overdue).not.toBeNull();
    await svc.confirmPixDues(r.id);
    expect((await svc.getMembership())!.billing!.overdue).toBeNull();
  });
});
