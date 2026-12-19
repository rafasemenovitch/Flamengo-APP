/**
 * Pagamentos. O app nunca guarda o número do cartão: só bandeira, 4 últimos dígitos, nome,
 * validade e um token do provedor (na demonstração, um token falso). Ver docs/pagamentos/.
 */
export type CardBrand = 'visa' | 'mastercard' | 'elo' | 'amex' | 'hipercard' | 'outra';

export interface SavedCard {
  id: string;
  kind: 'card';
  brand: CardBrand;
  last4: string;
  holder: string;
  expMonth: number;
  expYear: number;
  /** Token do provedor de pagamento (nunca o número). */
  token: string;
  isDefault: boolean;
  isDemo: true;
}

export interface NewCardInput {
  number: string;
  holder: string;
  /** "MM/AA" */
  expiry: string;
  cvv: string;
}

/** Para que é o pagamento: aparece na fatura e no histórico. */
export type PaymentPurpose = 'loja' | 'ingresso' | 'mensalidade';

export type PaymentChoice = { kind: 'card'; cardId: string; installments: number } | { kind: 'pix' };

export interface PaymentRequest {
  amount: number;
  description: string;
  purpose: PaymentPurpose;
  choice: PaymentChoice;
}

export interface PaymentResult {
  id: string;
  status: 'approved' | 'declined' | 'pending';
  amount: number;
  /** "Visa •••• 4242 em 3x" ou "Pix". */
  methodLabel: string;
  /** Motivo, quando recusado ("Cartão recusado pelo banco"). */
  reason?: string;
  /** Pix: código copia e cola (sempre DEMONSTRATIVO) e validade. */
  pix?: { code: string; expiresAt: string };
  createdAt: string;
  isDemo: true;
}
