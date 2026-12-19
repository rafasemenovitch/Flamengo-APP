import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorState, Screen, Skeleton, Text, useAlerts, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import type { PaymentChoice, PaymentResult } from '@/types/payments';
import { formatCurrency, formatDayMonth } from '@/utils/format';
import { haptic } from '@/utils/haptics';
import { PaymentPicker, PixPanel } from './PaymentParts';

/** Pagar a mensalidade em aberto: cartão (à vista) ou Pix. */
export function PayDuesScreen() {
  const { colors, layout } = useTheme();
  const navigation = useNavigation();
  const { showToast } = useAlerts();
  const q = useAsync(() => services.membership.getMembership());
  const [choice, setChoice] = useState<PaymentChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pix, setPix] = useState<PaymentResult | null>(null);

  const done = () => {
    haptic.success();
    showToast('Mensalidade paga. Você está em dia.');
    navigation.goBack();
  };

  if (q.loading)
    return (
      <Screen title="Mensalidade">
        <View style={{ padding: layout.gutter, gap: 16 }}>
          <Skeleton height={80} />
          <Skeleton height={140} />
        </View>
      </Screen>
    );
  const due = q.data?.billing?.overdue;
  if (q.error || !due)
    return (
      <Screen title="Mensalidade" scroll={false}>
        <ErrorState title="Nada em aberto" message="Sua mensalidade está em dia." onRetry={() => navigation.goBack()} />
      </Screen>
    );

  const pay = async () => {
    if (!choice) return;
    setBusy(true);
    setError(null);
    try {
      const r = await services.membership.payDues(choice);
      if (r.status === 'approved') done();
      else if (r.status === 'pending') setPix(r);
      else {
        haptic.error();
        setError(r.reason ?? 'Pagamento recusado.');
      }
    } catch {
      setError('Não deu para pagar agora. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <Screen title="Mensalidade">
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 8, gap: 4 }}>
          <Text variant="bodyL" tone="secondary">
            {due.label}
          </Text>
          <Text variant="displayXl">{formatCurrency(due.amount)}</Text>
          <Text variant="bodyM" style={{ color: colors.accentText, marginTop: 4 }}>
            Venceu em {formatDayMonth(due.dueDate)}. Enquanto estiver em aberto, a pré-venda e os descontos ficam suspensos.
          </Text>
        </View>
        <View style={{ paddingHorizontal: layout.gutter, marginTop: 40 }}>
          {pix ? (
            <PixPanel
              result={pix}
              onPaid={async () => {
                const r = await services.membership.confirmPixDues(pix.id);
                if (r.status === 'approved') done();
                else setError('O Pix ainda não caiu. Confira no app do banco.');
              }}
            />
          ) : (
            <>
              <Text variant="sectionTitle" accessibilityRole="header" style={{ marginBottom: 8 }}>
                Como pagar
              </Text>
              <PaymentPicker amount={due.amount} value={choice} onChange={setChoice} maxInstallments={1} />
            </>
          )}
          {error && (
            <Text variant="bodyM" tone="danger" style={{ marginTop: 16 }}>
              {error}
            </Text>
          )}
        </View>
        <View style={{ height: 140 }} />
      </Screen>
      {!pix && (
        <SafeAreaView
          edges={['bottom']}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bgCanvas, borderTopWidth: 1, borderColor: colors.lineHairline }}
        >
          <View style={{ padding: layout.gutter }}>
            <Button label={`Pagar ${formatCurrency(due.amount)}`} onPress={pay} loading={busy} disabled={!choice} fullWidth />
          </View>
        </SafeAreaView>
      )}
    </View>
  );
}
