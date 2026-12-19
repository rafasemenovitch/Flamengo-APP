import type { Services } from '@/services/adapters';
import { createMockAssistantService } from './assistant';
import { createMockBolaoService } from './bolao';
import { createMockMembershipService, createMockStoreService } from './commerce';
import { createMockFlaTVService, createMockNewsService, createMockRecommendationService } from './content';
import { createLocalDailyGameService } from './dailyGame';
import { createMockGamificationService } from './gamification';
import { createMockMatchesService } from './matches';
import { createMockPaymentsService } from './payments';
import { createMockAuthService, createMockProfileService } from './profile';
import { withAccountProfile } from '@/services/supabase/profiles';
import { createDemoSeatMapService } from '@/services/seatmap/DemoSeatMapAdapter';
import { createDemoStadiumMapService } from '@/services/stadium/DemoStadiumAdapter';
import { createMockStadiumService, createMockTicketsService } from './tickets';

export {
  demoLocation,
  demoMember,
  demoScenario,
  DEMO_SCENARIOS,
  type DemoLocation,
  type DemoScenario,
} from './demoScenario';
export { seatMapDemo, type SeatMapDemoState } from './seatmapDemo';

export function createMockServices(): Services {
  const matches = createMockMatchesService();
  const tickets = createMockTicketsService();
  const stadium = createMockStadiumService();
  const store = createMockStoreService();
  const payments = createMockPaymentsService();
  const membership = createMockMembershipService(payments);
  const gamification = createMockGamificationService();
  const profile = withAccountProfile(createMockProfileService());
  return {
    matches,
    news: createMockNewsService(),
    flatv: createMockFlaTVService(),
    recommendations: createMockRecommendationService(),
    tickets,
    stadium,
    store,
    membership,
    payments,
    gamification,
    dailyGame: createLocalDailyGameService(),
    assistant: createMockAssistantService({
      matches,
      tickets,
      stadium,
      store,
      membership,
      gamification,
      profile,
    }),
    auth: createMockAuthService(),
    profile,
    bolao: createMockBolaoService(),
    venueMap: createDemoStadiumMapService(),
    seatmap: createDemoSeatMapService({ matches, tickets }),
  };
}
