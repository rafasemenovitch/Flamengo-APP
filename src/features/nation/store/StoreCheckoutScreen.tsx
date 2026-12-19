import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Screen, Skeleton, Text, useTheme } from '@/design-system';
import { AuthField } from '@/features/auth/AuthField';
import { PaymentPicker, PixPanel } from '@/features/payments/PaymentParts';
import type { RootStackParamList } from '@/navigation/types';
import { services } from '@/services';
import { useAppState } from '@/state/AppStateProvider';
import type { ShippingAddress } from '@/types/commerce';
import type { PaymentChoice, PaymentResult } from '@/types/payments';
import { formatCurrency } from '@/utils/format';
import { haptic } from '@/utils/haptics';

type Nav = NativeStackNavigationProp<RootStackParamList>;
const ADDRESS_KEY = '@flamengo/store-v1/address';
const EMPTY: ShippingAddress = { cep: '', street: '', number: '', complement: '', district: '', city: '', state: '' };

const formatCep = (t: string) => {
  const d = t.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

/** Endereço pelo CEP (ViaCEP, serviço público). Sem internet, a pessoa preenche à mão. */
async function lookupCep(cep: string): Promise<Partial<ShippingAddress> | null> {
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`);
    const j = (await res.json()) as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
    if (j.erro) return null;
    return { street: j.logradouro ?? '', district: j.bairro ?? '', city: j.localidade ?? '', state: j.uf ?? '' };
  } catch {
    return null;
  }
}

/** Finalizar: entrega, pagamento (cartão em até 10x ou Pix) e resumo. */
export function StoreCheckoutScreen() {
  const { colors, layout } = useTheme();
  const navigation = useNavigation<Nav>();
  const { cart, setCart } = useAppState();
  const [address, setAddress] = useState<ShippingAddress>(EMPTY);
  const [cepNote, setCepNote] = useState<string | null>(null);
  const [choice, setChoice] = useState<PaymentChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pix, setPix] = useState<PaymentResult | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(ADDRESS_KEY)
      .then((raw) => raw && setAddress(JSON.parse(raw) as ShippingAddress))
      .catch(() => undefined);
    void services.store.getCart().then(setCart);
  }, [setCart]);

  const set = (k: keyof ShippingAddress) => (v: string) => setAddress((a) => ({ ...a, [k]: v }));
  const onCep = async (t: string) => {
    const cep = formatCep(t);
    setAddress((a) => ({ ...a, cep }));
    setCepNote(null);
    if (cep.length === 9) {
      const found = await lookupCep(cep);
      if (found) setAddress((a) => ({ ...a, ...found }));
      else setCepNote('CEP não encontrado. Preencha o endereço.');
    }
  };
  const addressOk = address.cep.length === 9 && address.street.trim() && address.number.trim() && address.city.trim();

  const finish = async (payment: PaymentResult) => {
    await AsyncStorage.setItem(ADDRESS_KEY, JSON.stringify(address)).catch(() => undefined);
    const order = await services.store.checkout({ payment, address });
    setCart(await services.store.getCart());
    haptic.success();
    navigation.reset({
      index: 1,
      routes: [{ name: 'Tabs' }, { name: 'CheckoutResult', params: { orderId: order.orderId, total: order.total, kind: 'store', paidWith: order.paidWith } }],
    });
  };

  const pay = async () => {
    if (!cart || !choice) return;
    setBusy(true);
    setError(null);
    try {
      const r = await services.payments.pay({ amount: cart.total, description: 'Loja do Flamengo', purpose: 'loja', choice });
      if (r.status === 'approved') await finish(r);
      else if (r.status === 'pending') setPix(r);
      else {
        haptic.error();
        setError(r.reason ?? 'Pagamento recusado.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não deu para pagar agora.');
    } finally {
      setBusy(false);
    }
  };

  const row = (a: string, b: string, strong = false) => (
    <View key={a} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text variant={strong ? 'titleS' : 'bodyM'} tone={strong ? 'primary' : 'secondary'}>
        {a}
      </Text>
      <Text variant={strong ? 'displayS' : 'numericTable'}>{b}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen title="Finalizar">
          {!cart ? (
            <View style={{ padding: layout.gutter }}>
              <Skeleton height={200} />
            </View>
          ) : pix ? (
            <View style={{ paddingHorizontal: layout.gutter, paddingTop: 8, gap: 24 }}>
              <Text variant="displayM">Pague com Pix</Text>
              <PixPanel
                result={pix}
                onPaid={async () => {
                  const r = await services.payments.checkPix(pix.id);
                  if (r.status === 'approved') await finish(r);
                  else setError('O Pix ainda não caiu. Confira no app do banco.');
                }}
              />
              {error && (
                <Text variant="bodyM" tone="danger">
                  {error}
                </Text>
              )}
            </View>
          ) : (
            <View style={{ paddingHorizontal: layout.gutter, paddingTop: 8 }}>
              <Text variant="sectionTitle" accessibilityRole="header">
                Entrega
              </Text>
              <View style={{ gap: 12, marginTop: 16 }}>
                <AuthField label="CEP" value={address.cep} onChangeText={(t) => void onCep(t)} keyboardType="number-pad" placeholder="00000-000" autoComplete="postal-code" />
                {cepNote && (
                  <Text variant="bodyS" tone="danger">
                    {cepNote}
                  </Text>
                )}
                <AuthField label="Rua" value={address.street} onChangeText={set('street')} autoCapitalize="words" autoComplete="street-address" />
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <AuthField label="Número" value={address.number} onChangeText={set('number')} keyboardType="number-pad" />
                  </View>
                  <View style={{ flex: 2 }}>
                    <AuthField label="Complemento" value={address.complement ?? ''} onChangeText={set('complement')} placeholder="Opcional" autoCapitalize="words" />
                  </View>
                </View>
                {address.city ? (
                  <Text variant="bodyM" tone="secondary">
                    {[address.district, `${address.city} · ${address.state}`].filter(Boolean).join(', ')}
                  </Text>
                ) : null}
              </View>

              <Text variant="sectionTitle" accessibilityRole="header" style={{ marginTop: 40, marginBottom: 8 }}>
                Pagamento
              </Text>
              <PaymentPicker amount={cart.total} value={choice} onChange={setChoice} maxInstallments={10} minInstallment={80.01} />

              <Text variant="sectionTitle" accessibilityRole="header" style={{ marginTop: 40, marginBottom: 8 }}>
                Resumo
              </Text>
              {row(`${cart.items.reduce((n, i) => n + i.quantity, 0)} ${cart.items.length === 1 && cart.items[0]!.quantity === 1 ? 'item' : 'itens'}`, formatCurrency(cart.subtotal))}
              {cart.memberDiscount > 0 ? row('Cupom de sócio (15%)', `− ${formatCurrency(cart.memberDiscount)}`) : null}
              {row('Frete', cart.shipping === 0 ? 'Grátis' : formatCurrency(cart.shipping))}
              <View style={{ borderTopWidth: 1, borderColor: colors.lineHairline, marginTop: 6 }}>{row('Total', formatCurrency(cart.total), true)}</View>
              <Text variant="bodyS" tone="tertiary" style={{ marginTop: 8 }}>
                Compra simulada: nada é cobrado nem enviado. Cupom e frete são demonstrativos.
              </Text>
              {error && (
                <Text variant="bodyM" tone="danger" style={{ marginTop: 16 }}>
                  {error}
                </Text>
              )}
            </View>
          )}
          <View style={{ height: 140 }} />
        </Screen>
      </KeyboardAvoidingView>
      {cart && !pix && (
        <SafeAreaView
          edges={['bottom']}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bgCanvas, borderTopWidth: 1, borderColor: colors.lineHairline }}
        >
          <View style={{ padding: layout.gutter }}>
            <Button
              label={addressOk ? `Pagar ${formatCurrency(cart.total)}` : 'Preencha a entrega'}
              onPress={pay}
              loading={busy}
              disabled={!addressOk || !choice}
              fullWidth
            />
          </View>
        </SafeAreaView>
      )}
    </View>
  );
}
