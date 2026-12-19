/**
 * Regras de cartão que valem para qualquer provedor: bandeira pelo número, dígito verificador
 * (Luhn), validade, tamanho do código de segurança e formatação enquanto se digita.
 */
import type { CardBrand } from '@/types/payments';

/** Prefixos da Elo (BINs públicos mais comuns); vêm antes de Visa e Mastercard. */
const ELO = [
  '401178', '401179', '431274', '438935', '451416', '457393', '457631', '457632', '504175', '506699',
  '5067', '509', '627780', '636297', '636368', '650', '6516', '6550',
];
const HIPERCARD = ['606282', '3841'];

export function cardBrand(number: string): CardBrand {
  const n = number.replace(/\D/g, '');
  if (!n) return 'outra';
  if (HIPERCARD.some((p) => n.startsWith(p))) return 'hipercard';
  if (ELO.some((p) => n.startsWith(p))) return 'elo';
  if (/^3[47]/.test(n)) return 'amex';
  if (/^4/.test(n)) return 'visa';
  if (/^(5[1-5]|2(2[2-9][1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720))/.test(n)) return 'mastercard';
  return 'outra';
}

export const BRAND_LABEL: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
  amex: 'Amex',
  hipercard: 'Hipercard',
  outra: 'Cartão',
};

/** Tamanho do número por bandeira. */
export function cardLength(brand: CardBrand) {
  return brand === 'amex' ? 15 : brand === 'hipercard' ? 16 : 16;
}

export function luhn(number: string) {
  const n = number.replace(/\D/g, '');
  if (n.length < 12) return false;
  let sum = 0;
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** "4242424242424242" → "4242 4242 4242 4242" (Amex: 4-6-5). */
export function formatCardNumber(input: string) {
  const n = input.replace(/\D/g, '');
  const brand = cardBrand(n);
  const digits = n.slice(0, cardLength(brand));
  if (brand === 'amex') return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10)].filter(Boolean).join(' ');
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

/** "0827" → "08/27". */
export function formatExpiry(input: string) {
  const n = input.replace(/\D/g, '').slice(0, 4);
  return n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
}

/** Validade "MM/AA" ainda vale no mês de `now`? */
export function parseExpiry(expiry: string, now = new Date()): { month: number; year: number } | null {
  const m = /^(\d{2})\/(\d{2})$/.exec(expiry.trim());
  if (!m) return null;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return null;
  const end = new Date(year, month, 1); // primeiro dia do mês seguinte
  if (end <= now) return null;
  return { month, year };
}

export function cvvLength(brand: CardBrand) {
  return brand === 'amex' ? 4 : 3;
}

export type CardErrors = Partial<Record<'number' | 'holder' | 'expiry' | 'cvv', string>>;

/** Erros por campo, em texto curto para a tela. Vazio quando tudo vale. */
export function validateCard(input: { number: string; holder: string; expiry: string; cvv: string }, now = new Date()): CardErrors {
  const errors: CardErrors = {};
  const n = input.number.replace(/\D/g, '');
  const brand = cardBrand(n);
  if (n.length !== cardLength(brand) || !luhn(n)) errors.number = 'Confira o número do cartão';
  if (input.holder.trim().split(/\s+/).length < 2) errors.holder = 'Nome como está no cartão';
  if (!parseExpiry(input.expiry, now)) errors.expiry = 'Validade inválida';
  if (input.cvv.replace(/\D/g, '').length !== cvvLength(brand)) errors.cvv = `${cvvLength(brand)} dígitos`;
  return errors;
}

/** Parcelas sem juros: até `max`, com parcela mínima de `minInstallment`. */
export function installmentOptions(amount: number, max = 4, minInstallment = 20) {
  const out: { count: number; value: number }[] = [];
  for (let c = 1; c <= max; c++) {
    const value = Math.floor((amount / c) * 100) / 100;
    if (c > 1 && value < minInstallment) break;
    out.push({ count: c, value });
  }
  return out;
}
