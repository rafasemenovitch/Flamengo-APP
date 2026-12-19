import { createLocalDailyGameService } from '@/services/mock/dailyGame';
import { createDemoStadiumMapService } from '@/services/stadium/DemoStadiumAdapter';
import type { Services } from '@/services/adapters';

/**
 * Integrações reais (APIs oficiais do clube, bilheteria, loja, CRM de sócios,
 * LLM do Assistente). Ainda não implementadas: cada domínio deve ganhar seu
 * próprio arquivo aqui (ex.: live/matches.ts) implementando a interface de
 * services/adapters — a UI não muda.
 *
 * Enquanto isso, qualquer chamada falha com uma mensagem clara.
 */
function notImplemented<T extends object>(domain: string): T {
  return new Proxy({} as T, {
    get(_target, method) {
      return () => {
        throw new Error(
          `Integração live de "${domain}.${String(method)}" ainda não foi implementada. Use EXPO_PUBLIC_DATA_SOURCE=demo.`
        );
      };
    },
  });
}

export function createLiveServices(): Services {
  return {
    matches: notImplemented('matches'),
    news: notImplemented('news'),
    flatv: notImplemented('flatv'),
    recommendations: notImplemented('recommendations'),
    tickets: notImplemented('tickets'),
    stadium: notImplemented('stadium'),
    store: notImplemented('store'),
    membership: notImplemented('membership'),
    payments: notImplemented('payments'),
    gamification: notImplemented('gamification'),
    assistant: notImplemented('assistant'),
    auth: notImplemented('auth'),
    profile: notImplemented('profile'),
    bolao: notImplemented('bolao'),
    // Dados do mapa são locais (plantas e OSM); servem também à versão integrada.
    venueMap: createDemoStadiumMapService(),
    // Até existir o SupabaseDailyGameAdapter, o jogo diário roda no aparelho.
    dailyGame: createLocalDailyGameService(),
    // A bilheteria real (lugares e preços) entra aqui quando o clube integrar.
    seatmap: notImplemented('seatmap'),
  };
}
