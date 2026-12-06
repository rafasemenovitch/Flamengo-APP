/**
 * Tipos do mapa de compra (seatmap). Vêm do schema por `import type`, então o zod não
 * entra no bundle do app.
 */
import type { z } from 'zod';

import type {
  BlockSchema,
  BoxSchema,
  SectorSchema,
  ShapeSchema,
  StadiumSpecSchema,
  TierSchema,
} from './schema';

export type StadiumSpec = z.output<typeof StadiumSpecSchema>;
export type Shape = z.output<typeof ShapeSchema>;
export type Tier = z.output<typeof TierSchema>;
export type Sector = z.output<typeof SectorSchema>;
export type Block = z.output<typeof BlockSchema>;
export type Box = z.output<typeof BoxSchema>;
export type SeatingRule = Sector['seatingRule'];
export type Confidence = Tier['confidence'];
export type SeatKind = 'comum' | 'cadeirante' | 'acompanhanteCadeirante' | 'obeso' | 'acompanhanteObeso';

/** Uma cadeira gerada a partir da especificação (posição em metros, referencial do gramado). */
export interface SeatPlace {
  /** `${blockId}:${fileira}:${número}`: estável entre app, cena e testes. */
  id: string;
  blockId: string;
  row: string;
  /** Índice da fileira a partir da frente (0 = A). */
  rowIndex: number;
  number: number;
  kind: SeatKind;
  /** Centro do assento em planta (u, v) e altura do piso (h). */
  u: number;
  v: number;
  h: number;
  /** Ângulo φ (graus) e direção em que a cadeira olha (graus, φ + 180 ajustado ao contorno). */
  phi: number;
  facing: number;
}

export type SeatStatus = 'livre' | 'ocupada' | 'reservada' | 'inexistente';

/**
 * Vizinhança real do estádio (OpenStreetMap), recortada a poucos metros em volta: só para
 * ambientar a cena de compra, não é mapa. Coordenadas (u, v) em metros, no referencial do gramado.
 */
export interface Surroundings {
  source: string;
  /** Raio do recorte (m, a partir do centro do gramado). */
  radius: number;
  roads: { kind: string; width: number; pts: [number, number][]; bridge?: boolean }[];
  paths: { width: number; pts: [number, number][] }[];
  areas: { kind: string; pts: [number, number][] }[];
  buildings: { h: number; kind: string; pts: [number, number][] }[];
  rails: [number, number][][];
  trees: [number, number][];
  /** Picos reais com altitude (u, v, m), para o relevo no horizonte (Tijuca, Sumaré...). */
  peaks?: [number, number, number][];
}
