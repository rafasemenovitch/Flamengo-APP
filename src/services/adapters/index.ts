import type { StadiumMapService } from '@/services/stadium/StadiumMapService';
import type { SeatMapService } from '@/services/seatmap/SeatMapService';
import type { AssistantService } from './AssistantService';
import type { BolaoService } from './BolaoService';
import type { FlaTVService, NewsService, RecommendationService } from './ContentService';
import type { DailyGameService } from './DailyGameService';
import type { GamificationService } from './GamificationService';
import type { MatchesService } from './MatchesService';
import type { MembershipService } from './MembershipService';
import type { PaymentsService } from './PaymentsService';
import type { AuthService, ProfileService } from './ProfileService';
import type { StadiumService } from './StadiumService';
import type { StoreService } from './StoreService';
import type { TicketsService } from './TicketsService';

export type * from './AssistantService';
export type * from './BolaoService';
export type * from './ContentService';
export type * from './DailyGameService';
export type * from './GamificationService';
export type * from './MatchesService';
export type * from './MembershipService';
export type * from './PaymentsService';
export type * from './ProfileService';
export type * from './StadiumService';
export type * from './StoreService';
export type * from './TicketsService';

/** Conjunto completo de serviços que a UI consome. */
export interface Services {
  matches: MatchesService;
  news: NewsService;
  flatv: FlaTVService;
  recommendations: RecommendationService;
  tickets: TicketsService;
  stadium: StadiumService;
  /** Mapa 3D do estádio (Modo Maracanã). */
  venueMap: StadiumMapService;
  /** Mapa 3D de compra (escolha do lugar). */
  seatmap: SeatMapService;
  store: StoreService;
  membership: MembershipService;
  /** Formas de pagamento e cobranças (loja, ingressos, mensalidade). */
  payments: PaymentsService;
  gamification: GamificationService;
  /** Jogos do dia: Quem é o Cria?. */
  dailyGame: DailyGameService;
  assistant: AssistantService;
  auth: AuthService;
  profile: ProfileService;
  bolao: BolaoService;
}
