/**
 * Controles escondidos do mapa de compra na demonstração (painel da Home):
 * - `enabled`: a chave `seatMap3D`. Ligada (padrão desde a fase 6), "Comprar ingresso" abre o
 *   mapa 3D; desligada, volta a compra antiga (reserva para a apresentação, se o aparelho falhar);
 * - ocupação forçada (lotado, metade, vazio, setor esgotado);
 * - perfil de qualidade (a luz é sempre de dia);
 * - plano de sócio (para ver os preços mudarem).
 */
import type { Scenario } from '@/services/seatmap/occupancy';

export interface SeatMapDemoState {
  enabled: boolean;
  scenario: Scenario;
  soldOutSector: string | null;
  quality: 'auto' | 'alto' | 'baixo';
  /** null: o plano do torcedor de demonstração. */
  planId: string | null;
  /** Último movimento medido na cena (fps, desenhos e triângulos por quadro). Só leitura. */
  perf?: { fps: number; drawCalls: number; triangles: number };
}

type Listener = (s: SeatMapDemoState) => void;

/** Na versão web (verificação visual), `?mapa3d=0` desliga a chave sem abrir o painel. */
const offByUrl = typeof window !== 'undefined' && typeof window.location?.search === 'string' && window.location.search.includes('mapa3d=0');

let state: SeatMapDemoState = {
  enabled: !offByUrl,
  scenario: 'normal',
  soldOutSector: null,
  quality: 'auto',
  planId: null,
};
const listeners = new Set<Listener>();

export const seatMapDemo = {
  get: () => state,
  set(patch: Partial<SeatMapDemoState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l(state));
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
