import type { NavigatorScreenParams, CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import type { ProductCategory } from '@/types/commerce';
import type { CompetitionId } from '@/types/match';
import type { VideoFormat } from '@/types/content';

export type TabParamList = {
  Inicio: undefined;
  Jogos: { initialTab?: 'calendario' | 'tabela' } | undefined;
  Ingressos: undefined;
  Nacao: undefined;
  Perfil: undefined;
};

/**
 * Telas internas ficam no stack raiz (acima das abas): abrem de qualquer
 * lugar com a mesma rota e escondem a tab bar, como nos apps de clubes.
 */
export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  // Jogos
  MatchDetail: { matchId: string };
  PlayerProfile: { playerId: string };
  Standings: { competitionId?: CompetitionId } | undefined;
  // Conteúdo
  News: undefined;
  FlaTV: { format?: Exclude<VideoFormat, 'unknown'> } | undefined;
  NewsDetail: { articleId: string };
  VideoDetail: { videoId: string };
  ShortVideo: { videoId: string };
  Notifications: undefined;
  // Ingressos
  TicketPurchase: { matchId: string };
  TicketWallet: undefined;
  TicketDetail: { ticketId: string };
  FaceEnrollment: undefined;
  /** Aberto a todos; `sectorId` só destaca um setor (ex.: vindo do ingresso). */
  StadiumMode: { sectorId?: string; tab?: 'estadio' | 'chegar' | 'filas' } | undefined;
  // Nação
  Store: { category?: ProductCategory } | undefined;
  Product: { productId: string };
  Cart: undefined;
  StoreCheckout: undefined;
  CheckoutResult: { orderId: string; total: number; kind: 'store' | 'tickets'; paidWith?: string };
  Membership: undefined;
  // Pagamentos
  /** `purpose: 'mensalidade'`: escolher o cartão que paga a mensalidade do sócio. */
  PaymentMethods: { purpose?: 'mensalidade' | 'compra' } | undefined;
  AddCard: { purpose?: 'mensalidade' | 'compra' } | undefined;
  PayDues: undefined;
  /** `confirm`: abre já pedindo a confirmação de assinar ou trocar. */
  MembershipPlan: { planId: string; confirm?: boolean };
  Gamification: { goalId?: string } | undefined;
  Trail: { tab?: 'trilha' | 'ganhar' | 'extrato' } | undefined;
  Rankings: undefined;
  Passport: undefined;
  Community: undefined;
  DailyQuiz: undefined;
  /** Quem é o Cria?. Os parâmetros servem só para prévias (prints de layout). */
  Cria: { secreto?: string; palpites?: string } | undefined;
  // Bolão
  Bolao: { tab?: 'palpites' | 'boloes' | 'regras' } | undefined;
  BolaoGuess: { matchId: string };
  BolaoPool: { poolId: string; tab?: 'classificacao' | 'rodada' | 'convidar' };
  BolaoCreate: undefined;
  BolaoJoin: { code?: string } | undefined;
  // Perfil
  Settings: undefined;
  FeaturePresentation: undefined;
  EditProfile: undefined;
  Favorites: undefined;
  History: undefined;
  // Dev
  DesignSystem: undefined;
  // Assistente
  Assistant: { initialQuestion?: string } | undefined;
};

export type RootScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

declare global {
  namespace ReactNavigation {
    // Tipagem global do useNavigation().
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
