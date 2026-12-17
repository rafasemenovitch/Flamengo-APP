import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorState, Screen, Skeleton, Text, useAlerts, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import type { RootStackParamList } from '@/navigation/types';
import { services } from '@/services';
import { formatCurrency } from '@/utils/format';
import { haptic } from '@/utils/haptics';
import { MemberCard, PlanCardArt, planShortName } from './MemberCard';
import { FactRow } from './MembershipParts';

/**
 * Um plano por inteiro: o cartão, para quem é, o preço, os três números e cada benefício
 * explicado. Embaixo, fixo, assinar ou trocar (simulado: nada é cobrado).
 */
export function MembershipPlanScreen() {
  const { colors, layout } = useTheme();
  const navigation = useNavigation();
  const { planId, confirm } = useRoute<RouteProp<RootStackParamList, 'MembershipPlan'>>().params;
  const { showToast } = useAlerts();
  const [confirming, setConfirming] = useState(!!confirm);
  const [saving, setSaving] = useState(false);
  const q = useAsync(async () => {
    const [plans, membership] = await Promise.all([
      services.membership.getPlans(),
      services.membership.getMembership(),
    ]);
    return { plan: plans.find((p) => p.id === planId), membership, current: plans.find((p) => p.id === membership?.planId) };
  }, [planId]);

  if (q.loading)
    return (
      <Screen title="Plano">
        <View style={{ padding: layout.gutter, gap: 24 }}>
          <Skeleton height={220} />
          <Skeleton height={48} width="70%" />
        </View>
      </Screen>
    );
  if (q.error || !q.data?.plan)
    return (
      <Screen title="Plano" scroll={false}>
        <ErrorState onRetry={q.reload} />
      </Screen>
    );
  const { plan, membership, current } = q.data;
  const mine = current?.id === plan.id;
  const verb = membership ? 'Mudar para' : 'Assinar';

  const save = async () => {
    setSaving(true);
    try {
      await services.membership.changePlan(plan.id);
      haptic.success();
      showToast(membership ? `Agora você é ${planShortName(plan)}` : `Bem-vindo ao ${planShortName(plan)}`);
      navigation.goBack();
    } catch {
      showToast('Não deu para trocar agora. Tente de novo.');
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <Screen title={plan.name}>
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 8 }}>
          {mine && membership ? <MemberCard membership={membership} plan={plan} /> : <PlanCardArt plan={plan} />}
          <View style={{ marginTop: 28, gap: 12 }}>
            <Text variant="titleL">{plan.tagline}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <Text variant="displayM">{formatCurrency(plan.monthlyPrice)}</Text>
              <Text variant="bodyM" tone="secondary">
                por mês{plan.priceIsEstimate ? ', valor estimado' : ''}
              </Text>
            </View>
          </View>
          <View style={{ marginTop: 32 }}>
            <FactRow facts={plan.facts} />
          </View>
        </View>

        <View style={{ marginTop: 48, paddingHorizontal: layout.gutter }}>
          <Text variant="sectionTitle" accessibilityRole="header" style={{ marginBottom: 8 }}>
            O que vem no plano
          </Text>
          {plan.details.map((d, i) => (
            <View
              key={d.title}
              style={{
                paddingVertical: 18,
                gap: 4,
                borderTopWidth: i ? 1 : 0,
                borderColor: colors.lineHairline,
              }}
            >
              <Text variant="titleM">{d.title}</Text>
              <Text variant="bodyM" tone="secondary">
                {d.text}
              </Text>
            </View>
          ))}
        </View>
        <View style={{ height: 140 }} />
      </Screen>

      <SafeAreaView
        edges={['bottom']}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: colors.bgCanvas,
          borderTopWidth: 1,
          borderColor: colors.lineHairline,
        }}
      >
        <View style={{ padding: layout.gutter, gap: 12 }}>
          {mine ? (
            <Text variant="bodyM" tone="secondary" align="center">
              Este é o seu plano.
            </Text>
          ) : confirming ? (
            <>
              <Text variant="bodyM">
                {verb} {planShortName(plan)} por {formatCurrency(plan.monthlyPrice)} por mês?{' '}
                <Text variant="bodyM" tone="secondary">
                  Nada é cobrado nesta versão.
                </Text>
              </Text>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Button label="Voltar" variant="secondary" onPress={() => setConfirming(false)} style={{ flex: 1 }} />
                <Button label="Confirmar" onPress={save} loading={saving} style={{ flex: 1 }} />
              </View>
            </>
          ) : (
            <Button label={`${verb} ${planShortName(plan)}`} onPress={() => setConfirming(true)} fullWidth />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}
