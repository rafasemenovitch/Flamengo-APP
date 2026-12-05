/**
 * Mensagens entre o app (React Native) e a cena do mapa de compra (WebView). Tipos compartilhados
 * pelos dois lados. Toda a interface fora da cena (cabeçalho, breadcrumb, folhas, cards) é do app;
 * a cena só desenha, anima a câmera e avisa dos toques.
 */
import type { StadiumSpec } from '../../src/services/seatmap/types';

export type Level = 'estadio' | 'setor' | 'bloco';
export type Theme = 'escuro' | 'claro';
export type LightingPreset = 'dia' | 'noite';
export type QualityProfile = 'alto' | 'baixo';

/** Estado de venda de cada setor na partida: 0 à venda, 1 fora da venda (visitante, cativas), 2 esgotado. */
export type SectorSaleState = 0 | 1 | 2;

export interface NavTarget {
  level: Level;
  sectorId?: string;
  blockId?: string;
}

/** App → cena */
export type ToScene =
  | {
      type: 'init';
      spec: StadiumSpec;
      theme: Theme;
      lighting: LightingPreset;
      quality?: QualityProfile;
      /** Data e hora do jogo (ISO), para a posição do sol. */
      matchDate: string;
      sectorStates: Record<string, SectorSaleState>;
      reducedMotion?: boolean;
    }
  | { type: 'setSectorStates'; states: Record<string, SectorSaleState> }
  | { type: 'setTheme'; theme: Theme }
  | { type: 'setLighting'; lighting: LightingPreset }
  | { type: 'setQuality'; quality: QualityProfile }
  /** Espaço coberto pela interface do app (fração da altura da tela). */
  | { type: 'setInsets'; top: number; bottom: number }
  | { type: 'goTo'; target: NavTarget; animate?: boolean }
  | { type: 'back' }
  /** Destaque sem navegar (ex.: toque na lista de setores da folha). */
  | { type: 'highlight'; sectorId: string | null }
  // fase 4
  | { type: 'setAvailability'; blocks: Record<string, number[]>; boxesSold: Record<string, boolean> }
  | { type: 'setQuantity'; quantity: number }
  | { type: 'selectSeats'; seatIds: string[] }
  | { type: 'clearSelection' }
  | { type: 'openSeatView'; seatId?: string; boxId?: string }
  | { type: 'captureView'; seatId?: string; boxId?: string }
  | { type: 'closeSeatView' }
  | { type: 'highlightTicket'; seatIds: string[] };

/** Cena → app */
export type FromScene =
  | { type: 'ready'; ms: number }
  | { type: 'levelChanged'; target: NavTarget }
  /** `available` false: setor fora da venda ou esgotado (a cena não navega; o app explica). */
  | { type: 'sectorTapped'; sectorId: string; available: boolean }
  | { type: 'blockTapped'; blockId: string; sectorId: string }
  | { type: 'boxTapped'; boxId: string; sectorId: string }
  /** Toque longo: etiqueta sem navegar, na posição (px) do ponto tocado. */
  | { type: 'longPressed'; kind: 'sector' | 'block' | 'box'; id: string; sectorId: string; x: number; y: number }
  | { type: 'longPressEnded' }
  // fase 4
  /** Cadeira tocada e o grupo escolhido para a quantidade (`partial`: não coube o grupo inteiro). */
  | { type: 'seatTapped'; seatId: string; seatIds: string[]; partial: boolean }
  /** Toque numa ocupada: o app mostra "Ocupada" e vibra de leve, na posição (px). */
  | { type: 'seatUnavailableTapped'; seatId: string; x: number; y: number }
  | { type: 'seatViewCaptured'; seatId: string; imageDataUrl: string }
  | { type: 'seatViewOpened'; kind: 'seat' | 'box'; id: string }
  | { type: 'seatViewClosed' }
  | { type: 'perf'; fps: number; drawCalls: number; triangles: number }
  | { type: 'error'; message: string };
