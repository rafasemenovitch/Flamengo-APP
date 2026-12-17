import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useRef } from 'react';
import { Linking, View } from 'react-native';

import { Button, ErrorState, ListGroup, ListItem, Screen, SectionTitle, Skeleton, Text, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import type { RootStackParamList } from '@/navigation/types';
import { services } from '@/services';
import type { MembershipPlan } from '@/types/commerce';
import { formatNumber } from '@/utils/format';
import { MemberCard, planShortName } from './MemberCard';
import { CouponRail, FactRow, PlanRow, PresaleBlock } from './MembershipParts';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "2026-11-06" → "novembro de 2026". */
function monthYear(iso: string) {
  const [y, mo] = iso.split('-');
  return `${MONTHS[Number(mo) - 1]} de ${y}`;
}

/** O jogo com venda aberta mais próximo e o menor preço de sócio nele. */
async function nextPresale(plan: MembershipPlan | undefined) {
  const [sales, upcoming] = await Promise.all([
    services.tickets.getSales(),
    services.matches.getMatches({ when: 'upcoming' }),
  ]);
  const match = upcoming.find((m) => m.ticketsOnSale && sales.some((s) => s.matchId === m.id));
  if (!match) return null;
  const sale = sales.find((s) => s.matchId === match.id)!;
  const pct = plan?.ticketDiscountPct ?? 0;
  const fromPrice = Math.min(...sale.sectors.map((s) => s.priceFull * (1 - pct / 100)));
  return { match, fromPrice, discountPct: pct };
}

/** Sócio-Torcedor: a carteirinha, o que dá para usar agora e os planos. */
export function MembershipScreen() {
  const { layout, radius } = useTheme();
  const navigation = useNavigation<Nav>();
  const q = useAsync(async () => {
    const [plans, membership, coupons, info] = await Promise.all([
      services.membership.getPlans(),
      services.membership.getMembership(),
      services.membership.getCoupons(),
      services.membership.getProgramInfo(),
    ]);
    const plan = plans.find((p) => p.id === membership?.planId);
    const presale = membership ? await nextPresale(plan).catch(() => null) : null;
    return { plans, membership, plan, coupons, info, presale };
  });

  // Volta da tela do plano (troca ou assinatura): atualiza sem piscar.
  const first = useRef(true);
  const { refresh } = q;
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else void refresh();
    }, [refresh])
  );

  if (q.loading)
    return (
      <Screen title="Sócio-Torcedor">
        <View style={{ padding: layout.gutter, gap: 24 }}>
          <Skeleton height={60} width="60%" />
          <Skeleton height={220} radius={radius.l} />
          <Skeleton height={64} />
        </View>
      </Screen>
    );
  if (q.error || !q.data)
    return (
      <Screen title="Sócio-Torcedor" scroll={false}>
        <ErrorState onRetry={q.reload} />
      </Screen>
    );
  const { plans, membership: m, plan, coupons, info, presale } = q.data;
  const member = !!(m && plan);

  return (
    <Screen title="Sócio-Torcedor" refreshing={q.refreshing} onRefresh={q.refresh}>
      {m && plan ? (
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 16 }}>
          <Text variant="bodyL" tone="secondary">
            {m.status === 'active' ? 'Sócio em dia' : 'Sócio com pendência'}
          </Text>
          <Text variant="displayL">Nação {planShortName(plan)}</Text>
          <View style={{ marginTop: 24 }}>
            <MemberCard membership={m} plan={plan} />
          </View>
          <View style={{ marginTop: 32 }}>
            <FactRow
              facts={[
                { value: formatNumber(m.priorityPoints), label: 'pontos de prioridade' },
                plan.ticketDiscountPct > 0
                  ? { value: `${plan.ticketDiscountPct}%`, label: 'na inteira' }
                  : plan.facts[1]!,
                { value: `${plan.ticketPriority}º`, label: 'na fila de compra' },
              ]}
            />
          </View>
        </View>
      ) : (
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 16, gap: 8 }}>
          <Text variant="bodyL" tone="secondary">
            Você ainda não é sócio
          </Text>
          <Text variant="displayL">Escolha seu plano</Text>
          <Text variant="bodyM" tone="secondary" style={{ marginTop: 4 }}>
            Todo plano entra na pré-venda. Os planos Maraca dão desconto na inteira no Maracanã.
          </Text>
        </View>
      )}

      {presale && (
        <View style={{ marginTop: 48 }}>
          <SectionTitle title="Pré-venda" />
          <View style={{ paddingHorizontal: layout.gutter }}>
            <PresaleBlock {...presale} />
          </View>
        </View>
      )}

      {coupons.length > 0 && (
        <View style={{ marginTop: 48 }}>
          <SectionTitle title="Descontos" />
          <CouponRail coupons={coupons} />
        </View>
      )}

      {member && (
        <View style={{ marginTop: 48 }}>
          <SectionTitle title="Seu plano" />
          <ListGroup>
            <ListItem
              title="Meus ingressos"
              icon="ticket-outline"
              onPress={() => navigation.navigate('TicketWallet')}
            />
            <ListItem
              title="Entrada por biometria"
              subtitle="Cadastre o rosto uma vez e entre sem ingresso na mão"
              icon="scan-outline"
              onPress={() => navigation.navigate('FaceEnrollment')}
            />
            <ListItem
              title="Jogos no Maracanã"
              icon="calendar-outline"
              onPress={() => navigation.navigate('Tabs', { screen: 'Jogos', params: { initialTab: 'calendario' } })}
            />
            <ListItem
              title={`Tudo do ${planShortName(plan!)}`}
              icon="card-outline"
              onPress={() => navigation.navigate('MembershipPlan', { planId: plan!.id })}
            />
          </ListGroup>
        </View>
      )}

      <View style={{ marginTop: 48 }}>
        <SectionTitle title="Planos" />
        <View style={{ paddingHorizontal: layout.gutter, gap: 16 }}>
          {plans.map((p) => (
            <PlanRow key={p.id} plan={p} current={p.id === plan?.id} member={member} />
          ))}
        </View>
      </View>

      <View style={{ paddingHorizontal: layout.gutter, marginTop: 32, gap: 4 }}>
        <Text variant="bodyS" tone="tertiary">
          Preços de referência de {monthYear(info.checkedAt)}. Nada é cobrado nesta versão.
        </Text>
        <Button
          label="Site oficial da Nação"
          variant="link"
          icon="open-outline"
          onPress={() => Linking.openURL(info.officialUrl).catch(() => undefined)}
        />
      </View>
    </Screen>
  );
}
