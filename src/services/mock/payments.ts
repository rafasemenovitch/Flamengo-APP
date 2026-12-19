/**
 * Pagamentos de demonstração: nada é cobrado. Os cartões ficam no aparelho (AsyncStorage) só com
 * bandeira, final, nome e validade; o "token" é falso. Cartões de teste, como nos provedores:
 *   4242 4242 4242 4242 → aprovado
 *   4000 0000 0000 0002 → recusado pelo banco
 * Qualquer outro número válido (Luhn) é aprovado.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { CardValidationError, type PaymentsService } from '@/services/adapters/PaymentsService';
import { BRAND_LABEL, cardBrand, parseExpiry, validateCard } from '@/services/payments/card';
import type { PaymentResult, SavedCard } from '@/types/payments';
import { delay, newId } from './utils';

const KEY = '@flamengo/payments-v1/cards';
const DECLINE = '4000000000000002';

/** Cartão do torcedor de demonstração (paga a mensalidade do sócio). */
export const DEMO_CARD: SavedCard = {
  id: 'card-demo',
  kind: 'card',
  brand: 'visa',
  last4: '4242',
  holder: 'TORCEDOR DEMONSTRATIVO',
  expMonth: 8,
  expYear: 2030,
  token: 'demo_tok_visa_4242',
  isDefault: true,
  isDemo: true,
};

let cards: SavedCard[] | null = null;
const payments = new Map<string, PaymentResult>();

async function load(): Promise<SavedCard[]> {
  if (cards) return cards;
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  cards = raw ? (JSON.parse(raw) as SavedCard[]) : [DEMO_CARD];
  return cards;
}

async function save(next: SavedCard[]) {
  cards = next;
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
  return next;
}

export function cardLabel(c: Pick<SavedCard, 'brand' | 'last4'>) {
  return `${BRAND_LABEL[c.brand]} •••• ${c.last4}`;
}

export function createMockPaymentsService(): PaymentsService {
  return {
    getCards: async () => delay(await load(), 150),
    async addCard(input, options) {
      const errors = validateCard(input);
      if (Object.keys(errors).length) throw new CardValidationError(errors);
      const number = input.number.replace(/\D/g, '');
      const exp = parseExpiry(input.expiry)!;
      const list = await load();
      const makeDefault = options?.makeDefault ?? list.length === 0;
      const card: SavedCard = {
        id: newId('card'),
        kind: 'card',
        brand: cardBrand(number),
        last4: number.slice(-4),
        holder: input.holder.trim().toUpperCase(),
        expMonth: exp.month,
        expYear: exp.year,
        token: number === DECLINE ? 'demo_tok_decline' : `demo_tok_${newId('t')}`,
        isDefault: makeDefault,
        isDemo: true,
      };
      await save([...list.map((c) => (makeDefault ? { ...c, isDefault: false } : c)), card]);
      return delay(card, 700);
    },
    async removeCard(id) {
      const list = (await load()).filter((c) => c.id !== id);
      if (list.length && !list.some((c) => c.isDefault)) list[0] = { ...list[0]!, isDefault: true };
      return delay(await save(list), 200);
    },
    async setDefaultCard(id) {
      return delay(await save((await load()).map((c) => ({ ...c, isDefault: c.id === id }))), 150);
    },
    async pay(req) {
      const createdAt = new Date().toISOString();
      if (req.amount <= 0) throw new Error('Valor inválido');
      if (req.choice.kind === 'pix') {
        const r: PaymentResult = {
          id: newId('PIX'),
          status: 'pending',
          amount: req.amount,
          methodLabel: 'Pix',
          pix: { code: 'DEMONSTRATIVO-PIX-SEM-VALOR', expiresAt: new Date(Date.now() + 30 * 60000).toISOString() },
          createdAt,
          isDemo: true,
        };
        payments.set(r.id, r);
        return delay(r, 600);
      }
      const { cardId, installments } = req.choice;
      const card = (await load()).find((c) => c.id === cardId);
      if (!card) throw new Error('Cartão não encontrado');
      const label = `${cardLabel(card)}${installments > 1 ? ` em ${installments}x` : ''}`;
      const declined = card.token === 'demo_tok_decline';
      const r: PaymentResult = {
        id: newId('PAG'),
        status: declined ? 'declined' : 'approved',
        amount: req.amount,
        methodLabel: label,
        reason: declined ? 'Cartão recusado pelo banco. Tente outro cartão ou o Pix.' : undefined,
        createdAt,
        isDemo: true,
      };
      payments.set(r.id, r);
      return delay(r, 1200);
    },
    async checkPix(paymentId) {
      const r = payments.get(paymentId);
      if (!r) throw new Error('Pagamento não encontrado');
      const done = { ...r, status: 'approved' as const };
      payments.set(paymentId, done);
      return delay(done, 900);
    },
  };
}

/** Só para testes: volta ao cartão de demonstração. */
export function resetDemoPayments() {
  cards = null;
  payments.clear();
  return AsyncStorage.removeItem(KEY).catch(() => undefined);
}
