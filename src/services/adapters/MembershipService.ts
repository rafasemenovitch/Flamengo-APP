import type { PaymentChoice, PaymentResult } from '@/types/payments';
import type { Benefit, MemberCoupon, Membership, MembershipPlan, MembershipProgramInfo } from '@/types/commerce';

/** Sócio-Torcedor: planos, carteirinha e benefícios. */
export interface MembershipService {
  getPlans(): Promise<MembershipPlan[]>;
  /** null quando o torcedor não é sócio. */
  getMembership(): Promise<Membership | null>;
  getBenefits(): Promise<Benefit[]>;
  /** Nome do programa, data de referência dos valores e fontes. */
  getProgramInfo(): Promise<MembershipProgramInfo>;
  /** Descontos de sócio para usar agora (vazio para quem não é sócio). */
  getCoupons(): Promise<MemberCoupon[]>;
  /** Assina ou troca de plano. Na demonstração não cobra nada e muda o preço dos ingressos. */
  changePlan(planId: string): Promise<Membership>;
  /** Paga a mensalidade em aberto. Aprovado: o sócio volta a ficar em dia. */
  payDues(choice: PaymentChoice): Promise<PaymentResult>;
  /** Pix da mensalidade: confere se caiu e, se caiu, deixa o sócio em dia. */
  confirmPixDues(paymentId: string): Promise<PaymentResult>;
  /** Cartão que paga a mensalidade todo mês. */
  setBillingCard(cardId: string): Promise<Membership>;
}
