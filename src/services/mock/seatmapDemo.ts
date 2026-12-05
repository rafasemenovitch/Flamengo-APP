/**
 * Controles escondidos do mapa de compra na demonstração (painel da Home):
 * - `enabled`: a chave `seatMap3D`. Ligada, "Comprar ingresso" abre o mapa 3D; desligada, a
 *   compra antiga continua igual (até a aprovação da troca, na fase 6);
 * - ocupação forçada (lotado, metade, vazio, setor esgotado);
 * - luz (automática pelo horário do jogo, dia ou noite) e perfil de qualidade;
 * - plano de sócio (para ver os preços mudarem).
 */
import type { Scenario } from '@/services/seatmap/occupancy';

export interface SeatMapDemoState {
  enabled: boolean;
  scenario: Scenario;
  soldOutSector: string | null;
  lighting: 'auto' | 'dia' | 'noite';
  quality: 'auto' | 'alto' | 'baixo';
  /** null: o plano do torcedor de demonstração. */
  planId: string | null;
}

type Listener = (s: SeatMapDemoState) => void;

/** Na versão web (verificação visual), `?mapa3d=1` liga a chave sem abrir o painel. */
const fromUrl = typeof window !== 'undefined' && typeof window.location?.search === 'string' && window.location.search.includes('mapa3d=1');

let state: SeatMapDemoState = {
  enabled: fromUrl,
  scenario: 'normal',
  soldOutSector: null,
  lighting: 'auto',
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
