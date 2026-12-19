import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useRef } from 'react';
import { Alert, View } from 'react-native';

import { Button, ErrorState, ListGroup, ListItem, Screen, Skeleton, Text, useAlerts, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import type { RootStackParamList } from '@/navigation/types';
import { services } from '@/services';
import type { SavedCard } from '@/types/payments';
import { BrandTile, cardTitle, cardValidity } from './PaymentParts';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Formas de pagamento (Perfil). Com `purpose: 'mensalidade'`, tocar num cartão escolhe o cartão
 * que paga a mensalidade do sócio.
 */
export function PaymentMethodsScreen() {
  const { colors, layout } = useTheme();
  const navigation = useNavigation<Nav>();
  const purpose = useRoute<RouteProp<RootStackParamList, 'PaymentMethods'>>().params?.purpose;
  const { showToast } = useAlerts();
  const q = useAsync(async () => {
    const [cards, membership] = await Promise.all([services.payments.getCards(), services.membership.getMembership()]);
    return { cards, billingCardId: membership?.billing?.cardId ?? null };
  });
  const first = useRef(true);
  const { refresh } = q;
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else void refresh();
    }, [refresh])
  );

  const pickForDues = async (c: SavedCard) => {
    await services.membership.setBillingCard(c.id);
    showToast(`A mensalidade passa a ser paga no ${cardTitle(c)}`);
    navigation.goBack();
  };

  const pickForPurchase = async (c: SavedCard) => {
    await services.payments.setDefaultCard(c.id);
    navigation.goBack();
  };

  const manage = (c: SavedCard) =>
    Alert.alert(cardTitle(c), `Validade ${cardValidity(c)}`, [
      ...(c.isDefault
        ? []
        : [{ text: 'Usar como padrão', onPress: () => void services.payments.setDefaultCard(c.id).then(() => q.refresh()) }]),
      {
        text: 'Remover cartão',
        style: 'destructive' as const,
        onPress: () => void services.payments.removeCard(c.id).then(() => q.refresh()),
      },
      { text: 'Cancelar', style: 'cancel' as const },
    ]);

  return (
    <Screen
      compactHeader
      title={purpose === 'mensalidade' ? 'Cartão da mensalidade' : purpose === 'compra' ? 'Pagar com' : 'Formas de pagamento'} refreshing={q.refreshing} onRefresh={q.refresh}>
      <View style={{ paddingHorizontal: layout.gutter, paddingTop: 8, paddingBottom: 20 }}>
        <Text variant="bodyM" tone="secondary">
          {purpose === 'mensalidade'
            ? 'Escolha o cartão cobrado todo mês.'
            : purpose === 'compra'
              ? 'O cartão escolhido vira o padrão.'
            : 'Valem para a loja, os ingressos e a mensalidade do sócio.'}
        </Text>
      </View>
      {q.loading ? (
        <View style={{ paddingHorizontal: layout.gutter, gap: 12 }}>
          <Skeleton height={60} />
          <Skeleton height={60} />
        </View>
      ) : q.error || !q.data ? (
        <ErrorState onRetry={q.reload} />
      ) : (
        <>
          <ListGroup>
            {q.data.cards.map((c) => {
              const dues = q.data!.billingCardId === c.id;
              const tags = [c.isDefault && 'Padrão', dues && 'Mensalidade'].filter(Boolean).join(' · ');
              return (
                <ListItem
                  key={c.id}
                  leading={<BrandTile brand={c.brand} />}
                  title={cardTitle(c)}
                  subtitle={`Validade ${cardValidity(c)}${tags ? ` · ${tags}` : ''}`}
                  trailing={
                    (purpose === 'mensalidade' && dues) || (purpose === 'compra' && c.isDefault) ? <Ionicons name="checkmark" size={20} color={colors.accentText} /> : undefined
                  }
                  chevron={!purpose}
                  onPress={() =>
                    purpose === 'mensalidade' ? void pickForDues(c) : purpose === 'compra' ? void pickForPurchase(c) : manage(c)
                  }
                />
              );
            })}
            {!purpose && (
              <ListItem leading={<BrandTile brand="pix" />} title="Pix" subtitle="Em toda compra, sem cadastro" chevron={false} />
            )}
          </ListGroup>
          <View style={{ paddingHorizontal: layout.gutter, marginTop: 24, gap: 16 }}>
            <Button
              label="Adicionar cartão"
              variant="secondary"
              icon="add"
              iconPosition="left"
              fullWidth
              onPress={() => navigation.navigate('AddCard', { purpose })}
            />
            <Text variant="bodyS" tone="tertiary">
              O número do cartão não fica no app: guardamos só a bandeira, o final e a validade. Nada é cobrado nesta versão.
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}
