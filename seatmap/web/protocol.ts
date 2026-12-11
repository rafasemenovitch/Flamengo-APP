/**
 * Mensagens entre o app (React Native) e a cena do mapa de compra (WebView). Tipos compartilhados
 * pelos dois lados. Toda a interface fora da cena (cabeçalho, breadcrumb, folhas, cards) é do app;
 * a cena só desenha, anima a câmera e avisa dos toques.
 */
import type { Scenario } from '../../src/services/seatmap/occupancy';
import type { StadiumSpec, Surroundings } from '../../src/services/seatmap/types';

/**
 * Ocupação da partida: a cena e o app calculam a mesma, determinística, a partir destes parâmetros
 * (`src/services/seatmap/occupancy.ts`). Mensagens pequenas no lugar de 77 mil estados.
 */
export interface OccupancyParams {
  matchId: string;
  scenario: Scenario;
  soldOut: string[];
  classic: boolean;
  /** Cadeiras já vendidas nesta sessão (compras do torcedor). */
  taken?: string[];
}

/** Marca de orientação numa vista: posição na imagem em frações (0..1). */
export interface ViewMark {
  kind: 'tunnel';
  x: number;
  y: number;
}

/** O que o mapa de compra recebe além da especificação (tipos soltos: os dados são do mapa do estádio). */
export interface CompraMapInit {
  data: unknown;
  styles: { light: unknown; dark: unknown };
  /** Nomes que aparecem no estádio, cada um sobre os setores dele. */
  areaLabels: { text: string; sectorIds: string[] }[];
  visitorSectors: string[];
}

export type Level = 'estadio' | 'setor' | 'bloco';
export type Theme = 'escuro' | 'claro';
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
      /** Vizinhança real recortada (OpenStreetMap), só para ambientar. */
      surroundings?: Surroundings;
      /**
       * Mapa de compra (MapLibre, o mesmo motor do mapa de orientação no estádio): dados do estádio, estilos
       * claro e escuro, nomes das áreas e setores da visitante. Sem isso, a página é a cena 3D.
       */
      map?: CompraMapInit;
      theme: Theme;
      quality?: QualityProfile;
      /** Data e hora do jogo (ISO), para a posição do sol. */
      matchDate: string;
      sectorStates: Record<string, SectorSaleState>;
      occupancy: OccupancyParams;
      reducedMotion?: boolean;
    }
  | { type: 'setSectorStates'; states: Record<string, SectorSaleState> }
  | { type: 'setTheme'; theme: Theme }
  | { type: 'setQuality'; quality: QualityProfile }
  /** Espaço coberto pela interface do app (fração da altura da tela). */
  | { type: 'setInsets'; top: number; bottom: number }
  | { type: 'goTo'; target: NavTarget; animate?: boolean }
  | { type: 'back' }
  /** Destaque sem navegar (ex.: toque na lista de setores da folha). */
  | { type: 'highlight'; sectorId: string | null }
  // fase 4
  | { type: 'setOccupancy'; occupancy: OccupancyParams; sectorStates: Record<string, SectorSaleState> }
  | { type: 'setReducedMotion'; on: boolean }
  | { type: 'setQuantity'; quantity: number }
  | { type: 'selectSeats'; seatIds: string[] }
  | { type: 'clearSelection' }
  | { type: 'openSeatView'; seatId?: string; boxId?: string; /** false: direto na cadeira, sem voo. */ animate?: boolean }
  /** Foto do ponto de vista (cadeira ou camarote); volta em `viewCaptured`. */
  | { type: 'captureView'; seatId?: string; boxId?: string; requestId: string }
  | { type: 'selectBox'; boxId: string | null }
  | { type: 'closeSeatView' }
  /** Depois da compra: voa até o lugar comprado e acende as cadeiras. */
  | { type: 'highlightTicket'; seatIds: string[] };

/** Cena → app */
export type FromScene =
  /** A página carregou e espera o `init`. */
  | { type: 'loaded' }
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
  /** Foto da vista; `marks`: marcas de orientação na foto (frações 0..1), como o túnel dos jogadores. */
  | { type: 'viewCaptured'; requestId: string; imageDataUrl: string | null; marks?: ViewMark[] }
  /** Marcas de orientação na vista do lugar aberta (frações da tela), com a câmera parada. */
  | { type: 'viewMarks'; items: ViewMark[] }
  | { type: 'seatViewOpened'; kind: 'seat' | 'box'; id: string }
  | { type: 'seatViewClosed' }
  | { type: 'perf'; fps: number; drawCalls: number; triangles: number }
  /**
   * Nomes na tela (px), com a câmera parada: setores no estádio, blocos dentro do setor. Lista
   * vazia quando a câmera começa a mexer (o app esconde). O texto é do app.
   */
  | { type: 'labels'; items: { kind: 'sector' | 'block'; id: string; x: number; y: number }[] }
  | { type: 'error'; message: string };
