import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DemoBadge, Monogram, Text, TreatedImage, useTheme } from '@/design-system';
import type { Membership, MembershipPlan } from '@/types/commerce';
import { useAppState } from '@/state/AppStateProvider';
import { haptic } from '@/utils/haptics';

/** "0000 1981 2019" → "•••• •••• 2019" (só os 4 últimos dígitos visíveis). */
function mask(n: string) {
  const digits = n.replace(/\s/g, '');
  return `•••• •••• ${digits.slice(-4)}`;
}

/** "2027-08-13" → "08/27", como num cartão. */
function shortValidity(iso: string) {
  const [y, m] = iso.split('-');
  return `${m}/${y!.slice(2)}`;
}

/** Nome curto do plano no cartão: "Nação Maraca 2" → "Maraca 2". */
export function planShortName(plan: MembershipPlan) {
  return plan.name.replace(/^Nação\s+/, '');
}

/**
 * Carteirinha do sócio: proporção de cartão, vermelho do clube (é o "seu"), foto tratada a 20% e
 * o monograma como marca-d'água. Toque mostra o número inteiro.
 */
export function MemberCard({ membership, plan }: { membership: Membership; plan: MembershipPlan }) {
  const { colors, radius } = useTheme();
  const { profile } = useAppState();
  const [reveal, setReveal] = useState(false);
  const holderName = membership.isDemo ? (profile?.name ?? membership.holderName) : membership.holderName;
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        setReveal((r) => !r);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Carteirinha demonstrativa, plano ${plan.name}, ${holderName}`}
      accessibilityHint={reveal ? 'Esconde o número de sócio' : 'Mostra o número de sócio inteiro'}
      style={{ aspectRatio: 1.586, borderRadius: radius.l, overflow: 'hidden', backgroundColor: colors.bgRed }}
    >
      <TreatedImage imageKey="member-card" aspect="wide" style={[StyleSheet.absoluteFill, { opacity: 0.2 }]} />
      <Monogram color="white" width={240} opacity={0.12} style={{ position: 'absolute', right: -56, bottom: -48 }} />
      <View style={{ flex: 1, padding: 20, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Monogram color="white" width={34} />
          <DemoBadge onMedia />
        </View>
        <View style={{ gap: 6 }}>
          <Text variant="displayM" tone="onPrimary" numberOfLines={1}>
            {holderName}
          </Text>
          <Text variant="numericTable" tone="onPrimary" style={{ letterSpacing: 2, opacity: 0.9 }}>
            {reveal ? membership.memberNumber : mask(membership.memberNumber)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          <CardField label="Plano" value={planShortName(plan)} />
          <CardField label="Desde" value={membership.since.slice(0, 4)} />
          <CardField label="Validade" value={shortValidity(membership.validUntil)} />
        </View>
      </View>
    </Pressable>
  );
}

function CardField({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="labelTab" tone="onPrimary" style={{ opacity: 0.7 }}>
        {label}
      </Text>
      <Text variant="displayS" tone="onPrimary">
        {value}
      </Text>
    </View>
  );
}

/** Cor do plano (o mesmo metal da tabela de níveis do app). */
export function useTierColor(plan: MembershipPlan) {
  const { colors } = useTheme();
  return { bronze: colors.bronze, silver: colors.silver, gold: colors.gold, black: colors.inkPrimary }[plan.tier];
}

/**
 * Cartão de um plano que ainda não é o seu: grafite com a faixa do metal do plano. O seu plano
 * aparece sempre como a carteirinha vermelha.
 */
export function PlanCardArt({ plan }: { plan: MembershipPlan }) {
  const { colors, radius } = useTheme();
  const tier = useTierColor(plan);
  return (
    <View
      accessible
      accessibilityLabel={`Cartão do plano ${plan.name}`}
      style={{ aspectRatio: 1.586, borderRadius: radius.l, overflow: 'hidden', backgroundColor: colors.bgRaised2 }}
    >
      <Monogram color="white" width={240} opacity={0.06} style={{ position: 'absolute', right: -56, bottom: -48 }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 6, backgroundColor: tier }} />
      <View style={{ flex: 1, padding: 20, justifyContent: 'space-between' }}>
        <Monogram color="red" width={34} />
        <View style={{ gap: 4 }}>
          <Text variant="labelM" style={{ color: tier }}>
            Nação
          </Text>
          <Text variant="displayL" numberOfLines={1}>
            {planShortName(plan)}
          </Text>
        </View>
      </View>
    </View>
  );
}
