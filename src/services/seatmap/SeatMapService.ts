/**
 * Contrato do mapa de compra (escolha de lugar). A implementação demonstrativa é o
 * DemoSeatMapAdapter; uma integração real com a bilheteria do clube implementa o mesmo contrato.
 */
import type { PurchaseResult, TicketType } from '@/types/tickets';

import type { Availability, Scenario } from './occupancy';
import type { StadiumSpec, Surroundings } from './types';

/** Parâmetros da ocupação da partida (a cena calcula a mesma a partir deles). */
export interface OccupancyInfo {
  matchId: string;
  scenario: Scenario;
  soldOut: string[];
  classic: boolean;
  taken: string[];
}

export interface SectorPrice {
  /** Preço do plano do torcedor (sócio) ou a inteira, se não for sócio. */
  plan: number;
  full: number;
  half: number;
  /** Nome do plano que define `plan` (null = não sócio). */
  planName: string | null;
}

/** 0 à venda, 1 fora da venda (visitante, cativas, imprensa), 2 esgotado. */
export type SaleState = 0 | 1 | 2;

export interface MatchSeatMap {
  spec: StadiumSpec;
  occupancy: OccupancyInfo;
  availability: Availability;
  sectorStates: Record<string, SaleState>;
  /** Setores da torcida visitante nesta partida (o mapa marca "Visitante"). */
  visitorSectors: string[];
  prices: Record<string, SectorPrice>;
  /** Preço do camarote inteiro por camarote. */
  boxPrices: Record<string, number>;
  espacoFlaPlus: number;
  /** Vizinhança real do estádio (OpenStreetMap), só para ambientar a cena. */
  surroundings?: Surroundings;
}

export interface Hold {
  id: string;
  matchId: string;
  sectorId: string;
  /** Cadeiras (setor com lugar marcado) ou vazio (setor livre: vale a quantidade). */
  seatIds: string[];
  boxId?: string;
  quantity: number;
  /** ISO: a reserva vale 10 minutos. */
  expiresAt: string;
}

export interface PurchaseOptions {
  type: TicketType;
  espacoFlaPlus: boolean;
}

export interface SeatMapService {
  /**
   * Tudo o que o mapa precisa para a partida: especificação, ocupação, estados e preços do plano.
   * `refresh`: busca a ocupação de novo (o torcedor pediu "Atualizar lugares": outros podem ter
   * comprado enquanto ele olhava).
   */
  getMatchSeatMap(matchId: string, options?: { refresh?: boolean }): Promise<MatchSeatMap>;
  /** Reserva temporária (10 min). Falha se algum lugar deixou de estar livre. */
  holdSeats(matchId: string, sectorId: string, seatIds: string[], quantity: number, boxId?: string): Promise<Hold>;
  releaseHold(holdId: string): Promise<void>;
  /** Compra simulada: nunca cobra; o ingresso vai para a carteira com o lugar. */
  confirmPurchase(holdId: string, options: PurchaseOptions): Promise<PurchaseResult>;
}

export const HOLD_MINUTES = 10;

/** O estádio da partida não tem mapa de compra (jogo fora de casa, por exemplo). */
export class SeatMapUnavailableError extends Error {
  constructor(venue: string) {
    super(`Sem mapa de compra para ${venue}`);
    this.name = 'SeatMapUnavailableError';
  }
}
