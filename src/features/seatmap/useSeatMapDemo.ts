import { useEffect, useState } from 'react';

import { seatMapDemo, type SeatMapDemoState } from '@/services';

/** Controles escondidos do mapa de compra (chave seatMap3D, ocupação, luz, qualidade, plano). */
export function useSeatMapDemo(): SeatMapDemoState {
  const [state, setState] = useState(seatMapDemo.get());
  useEffect(() => seatMapDemo.subscribe(setState), []);
  return state;
}
