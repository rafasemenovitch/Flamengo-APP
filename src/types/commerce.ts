/** Seções da loja no app (a Loja Oficial tem mais níveis; ver tools/loja/build.ts). */
export type ProductCategory = 'mantos' | 'roupas' | 'infantil' | 'bones' | 'acessorios';

/** Produto da Loja Oficial (gerado por `npm run loja:data`): preço e estoque reais da data da leitura. */
export interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  brand: string;
  section: ProductCategory;
  /** Caminho na Loja Oficial ("Mantos", "Jogo 1", "Masculino"). */
  path: string[];
  price: number;
  /** Preço anterior, quando em promoção. */
  listPrice: number | null;
  /** Parcelamento sem juros como a loja mostra. */
  installments: { count: number; value: number } | null;
  sizes: { label: string; available: boolean }[];
  /** Fotos no servidor de imagens da loja (tamanho escolhido na tela). */
  images: string[];
  description: string[];
  details: string[];
  /** Personalização com nome e número (feita no site oficial). */
  personalization: boolean;
  /** Página do produto na Loja Oficial. */
  url: string;
}

export type Product = StoreProduct;

export interface CartItem {
  productId: string;
  size?: string;
  quantity: number;
}

export interface Cart {
  items: (CartItem & { product: Product; lineTotal: number })[];
  subtotal: number;
  /** Cupom de sócio (demonstrativo): 15% para sócio em dia. */
  memberDiscount: number;
  shipping: number;
  total: number;
}

export interface ShippingAddress {
  cep: string;
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
}

export interface OrderResult {
  orderId: string;
  total: number;
  /** "Visa •••• 4242 em 3x" ou "Pix". */
  paidWith?: string;
  createdAt: string;
  isDemo: true;
}

export interface MembershipPlan {
  id: string;
  name: string;
  monthlyPrice: number;
  /** Cor de destaque do plano (token de paleta). */
  tier: 'bronze' | 'silver' | 'gold' | 'black';
  highlight?: string;
  /** 1 = prioridade máxima na compra de ingressos. */
  ticketPriority: number;
  /** Desconto sobre a inteira em jogos no Maracanã (0 quando o plano não tem). */
  ticketDiscountPct: number;
  /** Para quem é o plano (ex.: "Torcedores fora do Rio"). */
  audience?: string;
  /** Regra de convidados, como divulgada. */
  guests?: string;
  /** true quando o preço é estimado (fonte não divulgou o valor atualizado). */
  priceIsEstimate?: boolean;
  benefits: string[];
  /** Para quem é, numa linha ("Para quem torce longe do Rio"). */
  tagline: string;
  /** Os três números que definem o plano (desconto, fila, convidados...). */
  facts: PlanFact[];
  /** Cada benefício explicado, para a tela do plano. */
  details: { title: string; text: string }[];
}

export interface PlanFact {
  /** Número curto em Anybody ("65%", "2º"). */
  value: string;
  label: string;
}

/** Desconto de sócio para usar agora (cupom). Parceiros são genéricos e demonstrativos. */
export interface MemberCoupon {
  id: string;
  value: string;
  label: string;
  /** Onde vale ("Loja do Fla", "Rede de parceiros"). */
  where: string;
  /** Abre uma tela do app; sem ela, o cupom mostra o código. */
  route?: 'Store';
  isDemo: true;
}

/** Metadados do programa de sócio e das fontes consultadas. */
export interface MembershipProgramInfo {
  name: string;
  checkedAt: string;
  priceNote: string;
  officialUrl: string;
  sources: string[];
}

export interface Membership {
  planId: string;
  memberNumber: string;
  holderName: string;
  since: string;
  validUntil: string;
  status: 'active' | 'pending' | 'expired';
  /** Pontos de prioridade para compra de ingressos. */
  priorityPoints: number;
  /** Mensalidade: quanto, quando, em qual cartão e o que está em aberto. */
  billing?: MembershipBilling;
  isDemo: true;
}

export interface MembershipBilling {
  amount: number;
  /** Dia do mês em que a mensalidade é cobrada. */
  dueDay: number;
  /** Próxima cobrança (AAAA-MM-DD). */
  nextDue: string;
  cardId: string | null;
  /** "Visa •••• 4242" */
  cardLabel: string | null;
  /** Mensalidade vencida e não paga: tira o sócio da pré-venda até pagar. */
  overdue: { label: string; amount: number; dueDate: string } | null;
}

export interface Benefit {
  id: string;
  title: string;
  partner: string;
  description: string;
  category: 'ingressos' | 'loja' | 'experiencias' | 'parceiros';
  isDemo: true;
}
