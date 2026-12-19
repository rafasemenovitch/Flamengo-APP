import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, Crest, PressableScale, Text, useTheme } from '@/design-system';
import { competitionName } from '@/features/shared/MatchUI';
import type { RootStackParamList } from '@/navigation/types';
import type { MemberCoupon, MembershipBilling, MembershipPlan, PlanFact } from '@/types/commerce';
import type { Match } from '@/types/match';
import { formatCurrency, formatDayMonth, formatMatchDate } from '@/utils/format';
import { haptic } from '@/utils/haptics';
import { planShortName, useTierColor } from './MemberCard';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Três números lado a lado, separados por um fio (como os atalhos da Home). O número em
 * Anybody, o que ele significa embaixo, em Schibsted.
 */
export function FactRow({ facts, size = 'l' }: { facts: PlanFact[]; size?: 'l' | 'm' }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row' }}>
      {facts.map((f, i) => (
        <View
          key={f.label}
          accessible
          accessibilityLabel={`${f.value} ${f.label}`}
          style={{
            flex: 1,
            gap: size === 'l' ? 6 : 4,
            paddingLeft: i ? 16 : 0,
            paddingRight: 8,
            borderLeftWidth: i ? 1 : 0,
            borderColor: colors.lineHairline,
          }}
        >
          <Text variant={size === 'l' ? 'displayL' : 'displayM'} numberOfLines={1}>
            {f.value}
          </Text>
          <Text variant="bodyS" tone="secondary" numberOfLines={2}>
            {f.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Pré-venda aberta: o jogo, quanto o sócio paga e o botão de compra (o vermelho da tela).
 */
export function PresaleBlock({
  match,
  fromPrice,
  discountPct,
  locked,
}: {
  match: Match;
  fromPrice: number;
  discountPct: number;
  /** Mensalidade em aberto: a pré-venda fica suspensa até pagar. */
  locked?: boolean;
}) {
  const { colors, radius } = useTheme();
  const navigation = useNavigation<Nav>();
  const when = formatMatchDate(match.kickoff);
  return (
    <View style={{ backgroundColor: colors.bgRaised, borderRadius: radius.l, padding: 20, gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Crest team={match.homeTeam} size={36} />
        <Text variant="bodyS" tone="tertiary">
          ×
        </Text>
        <Crest team={match.awayTeam} size={36} />
        <View style={{ flex: 1 }} />
        <Text variant="displayS">{when.charAt(0).toUpperCase() + when.slice(1)}</Text>
      </View>
      <View style={{ gap: 4 }}>
        <Text variant="displayM">
          {match.homeTeam.shortName} × {match.awayTeam.shortName}
        </Text>
        <Text variant="bodyM" tone="secondary">
          {competitionName(match.competitionId)} · {match.venue.name}
        </Text>
      </View>
      {locked ? (
        <Text variant="bodyM" tone="secondary">
          Volta a valer quando a mensalidade for paga.
        </Text>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyS" tone="secondary">
              {discountPct > 0 ? `Com seus ${discountPct}%, a partir de` : 'A partir de'}
            </Text>
            <Text variant="displayS">{formatCurrency(fromPrice)}</Text>
          </View>
          <Button
            label="Comprar"
            size="sm"
            onPress={() => navigation.navigate('TicketPurchase', { matchId: match.id })}
            style={{ minWidth: 132 }}
          />
        </View>
      )}
    </View>
  );
}

const NOTCH = 9;

/**
 * Cupom no desenho do ingresso do app (picote e recortes). O da Loja abre a Loja; os de parceiros
 * viram e mostram o código, sempre DEMONSTRATIVO.
 */
function Coupon({ coupon }: { coupon: MemberCoupon }) {
  const { colors, radius } = useTheme();
  const navigation = useNavigation<Nav>();
  const [open, setOpen] = useState(false);
  const STUB = 96;
  return (
    <PressableScale
      scaleTo={0.98}
      onPress={() => {
        haptic.select();
        if (coupon.route) navigation.navigate(coupon.route);
        else setOpen((o) => !o);
      }}
      accessibilityLabel={`${coupon.value} ${coupon.label}, ${coupon.where}`}
      accessibilityHint={coupon.route ? 'Abre a Loja' : open ? 'Esconde o código' : 'Mostra o código do cupom'}
    >
      <View
        style={{
          width: 264,
          height: 116,
          flexDirection: 'row',
          backgroundColor: colors.bgRaised,
          borderRadius: radius.l,
          overflow: 'hidden',
        }}
      >
        <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>
          <Text variant="labelM" tone="secondary" numberOfLines={1}>
            {coupon.where}
          </Text>
          {open ? (
            <View style={{ gap: 2 }}>
              <Text variant="bodyS" tone="secondary">
                Código
              </Text>
              <Text variant="labelM" numberOfLines={1} style={{ letterSpacing: 1 }}>
                DEMONSTRATIVO
              </Text>
            </View>
          ) : (
            <View>
              <Text variant="displayL">{coupon.value}</Text>
              <Text variant="bodyS" tone="secondary" numberOfLines={1}>
                {coupon.label}
              </Text>
            </View>
          )}
        </View>
        <View
          style={{
            width: STUB,
            borderLeftWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.lineHairline,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="labelM" tone="brand">
            {coupon.route ? 'Usar' : open ? 'Fechar' : 'Ver código'}
          </Text>
        </View>
        {[0, 1].map((i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              right: STUB - NOTCH,
              top: i ? undefined : -NOTCH,
              bottom: i ? -NOTCH : undefined,
              width: NOTCH * 2,
              height: NOTCH * 2,
              borderRadius: NOTCH,
              backgroundColor: colors.bgCanvas,
            }}
          />
        ))}
      </View>
    </PressableScale>
  );
}

/** Trilho de cupons, encostado nas margens da tela. */
export function CouponRail({ coupons }: { coupons: MemberCoupon[] }) {
  const { layout } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: layout.gutter, gap: 12 }}
    >
      {coupons.map((c) => (
        <Coupon key={c.id} coupon={c} />
      ))}
    </ScrollView>
  );
}

/**
 * Um plano, para bater o olho: nome, para quem é, preço, os três números e as duas saídas
 * (conhecer o plano ou assinar). O seu plano não tem botão de assinar.
 */
export function PlanRow({ plan, current, member }: { plan: MembershipPlan; current: boolean; member: boolean }) {
  const { colors, radius } = useTheme();
  const navigation = useNavigation<Nav>();
  const tier = useTierColor(plan);
  const open = (confirm?: boolean) => navigation.navigate('MembershipPlan', { planId: plan.id, confirm });
  const [reais, centavos] = formatCurrency(plan.monthlyPrice).split(',');
  return (
    <View
      style={{
        backgroundColor: colors.bgRaised,
        borderRadius: radius.l,
        overflow: 'hidden',
        borderWidth: current ? 1 : 0,
        borderColor: colors.accent,
      }}
    >
      <View style={{ height: 4, backgroundColor: tier }} />
      <PressableScale onPress={() => open()} scaleTo={0.99} accessibilityLabel={`${plan.name}. ${plan.tagline}`}>
        <View style={{ padding: 20, gap: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              {current && (
                <Text variant="labelM" tone="brand">
                  Seu plano
                </Text>
              )}
              <Text variant="displayM">{planShortName(plan)}</Text>
              <Text variant="bodyM" tone="secondary">
                {plan.tagline}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <Text variant="displayS">{reais}</Text>
                <Text variant="labelTab" style={{ marginTop: 2 }}>
                  ,{centavos}
                </Text>
              </View>
              <Text variant="bodyS" tone="tertiary">
                por mês
              </Text>
            </View>
          </View>
          <FactRow facts={plan.facts} size="m" />
        </View>
      </PressableScale>
      <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingBottom: 20 }}>
        <Button label="Conhecer o plano" variant="secondary" size="sm" onPress={() => open()} style={{ flex: 1 }} />
        {!current && (
          <Button
            label={member ? 'Mudar' : 'Assinar'}
            variant="ghost"
            size="sm"
            onPress={() => open(true)}
            style={{ flex: 1 }}
          />
        )}
      </View>
    </View>
  );
}

/** Situação do sócio acima do nome do plano: ponto verde "Em dia" ou vermelho "Mensalidade em aberto". */
export function StatusLine({ overdue }: { overdue: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={overdue ? 'Mensalidade em aberto' : 'Sócio em dia'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: overdue ? colors.live : colors.success }} />
      <Text variant="bodyL" style={{ color: overdue ? colors.accentText : colors.inkSecondary }}>
        {overdue ? 'Mensalidade em aberto' : 'Em dia'}
      </Text>
    </View>
  );
}

/** Mensalidade vencida: quanto, desde quando, o que fica suspenso e o botão de pagar. */
export function OverdueBlock({ due }: { due: NonNullable<MembershipBilling['overdue']> }) {
  const { colors, radius } = useTheme();
  const navigation = useNavigation<Nav>();
  return (
    <View style={{ borderRadius: radius.l, borderWidth: 1, borderColor: colors.accent, padding: 20, gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text variant="titleM">{due.label}</Text>
        <Text variant="bodyM" tone="secondary">
          Venceu em {formatDayMonth(due.dueDate)}. Pré-venda e descontos voltam assim que pagar.
        </Text>
      </View>
      <Button label={`Pagar ${formatCurrency(due.amount)}`} onPress={() => navigation.navigate('PayDues')} fullWidth />
    </View>
  );
}

/** Mensalidade em dia: valor, dia, próxima cobrança e o cartão (trocável). */
export function BillingBlock({ billing }: { billing: MembershipBilling }) {
  const navigation = useNavigation<Nav>();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text variant="displayM">{formatCurrency(billing.amount)}</Text>
        <Text variant="bodyM" tone="secondary">
          todo dia {billing.dueDay}
        </Text>
      </View>
      <Text variant="bodyM" tone="secondary">
        {billing.overdue
          ? `Próxima em ${formatDayMonth(billing.nextDue)}`
          : `Próxima em ${formatDayMonth(billing.nextDue)}${billing.cardLabel ? `, no ${billing.cardLabel}` : ''}`}
      </Text>
      <Button
        label={billing.cardLabel ? 'Trocar cartão' : 'Escolher cartão'}
        variant="link"
        onPress={() => navigation.navigate('PaymentMethods', { purpose: 'mensalidade' })}
        style={{ alignSelf: 'flex-start', marginTop: 4 }}
      />
    </View>
  );
}

/** Os benefícios do plano, cada um com a explicação, separados por fios (sem caixas). */
export function PlanDetails({ plan }: { plan: MembershipPlan }) {
  const { colors } = useTheme();
  return (
    <View>
      {plan.details.map((d, i) => (
        <View key={d.title} style={{ paddingVertical: 18, gap: 4, borderTopWidth: i ? 1 : 0, borderColor: colors.lineHairline }}>
          <Text variant="titleM">{d.title}</Text>
          <Text variant="bodyM" tone="secondary">
            {d.text}
          </Text>
        </View>
      ))}
    </View>
  );
}
