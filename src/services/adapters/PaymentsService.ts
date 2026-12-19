import type { NewCardInput, PaymentRequest, PaymentResult, SavedCard } from '@/types/payments';

/**
 * Formas de pagamento e cobranças. A integração real usa o SDK do provedor para trocar o número
 * do cartão por um token no próprio aparelho (o número nunca passa pelo nosso servidor) e uma
 * Edge Function para cobrar (docs/pagamentos/README.md). A demonstração não cobra nada.
 */
export interface PaymentsService {
  getCards(): Promise<SavedCard[]>;
  /** Valida, gera o token e guarda só bandeira, final, nome e validade. */
  addCard(input: NewCardInput, options?: { makeDefault?: boolean }): Promise<SavedCard>;
  removeCard(id: string): Promise<SavedCard[]>;
  setDefaultCard(id: string): Promise<SavedCard[]>;
  pay(request: PaymentRequest): Promise<PaymentResult>;
  /** Pix: consulta se o pagamento caiu (na demonstração, confirma na hora). */
  checkPix(paymentId: string): Promise<PaymentResult>;
}

/** Erro de cartão com o campo que precisa de correção. */
export class CardValidationError extends Error {
  constructor(readonly fields: Partial<Record<'number' | 'holder' | 'expiry' | 'cvv', string>>) {
    super(Object.values(fields)[0] ?? 'Cartão inválido');
    this.name = 'CardValidationError';
  }
}
