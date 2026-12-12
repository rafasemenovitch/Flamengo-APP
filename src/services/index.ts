/**
 * PONTO ÚNICO de escolha da fonte de dados.
 *
 *   EXPO_PUBLIC_DATA_SOURCE=demo  → src/services/mock (dados de src/data/demo)
 *   EXPO_PUBLIC_DATA_SOURCE=live  → src/services/live (integrações reais)
 *
 * A UI só conhece `services` e as interfaces de services/adapters.
 */
import type { Services } from './adapters';
import { createLiveServices } from './live';
import { createMockServices } from './mock';
import { realFlaTV } from './flatv';

export type DataSource = 'demo' | 'live';

export const DATA_SOURCE: DataSource = process.env.EXPO_PUBLIC_DATA_SOURCE === 'live' ? 'live' : 'demo';

export const IS_DEMO = DATA_SOURCE === 'demo';

const base = IS_DEMO ? createMockServices() : createLiveServices();
export const services: Services = { ...base, ...realFlaTV((id) => base.flatv.getVideo(id)) };

export type * from './adapters';
export {
  demoLocation,
  demoMember,
  demoScenario,
  DEMO_SCENARIOS,
  type DemoLocation,
  type DemoScenario,
  seatMapDemo,
  type SeatMapDemoState,
} from './mock';
