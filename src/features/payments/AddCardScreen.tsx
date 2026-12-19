import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';

import { Button, Screen, Text, useAlerts, useTheme } from '@/design-system';
import { AuthField } from '@/features/auth/AuthField';
import type { RootStackParamList } from '@/navigation/types';
import { services } from '@/services';
import { CardValidationError } from '@/services/adapters/PaymentsService';
import { cardBrand, cvvLength, formatCardNumber, formatExpiry, validateCard, type CardErrors } from '@/services/payments/card';
import { haptic } from '@/utils/haptics';
import { CardPreview, cardTitle } from './PaymentParts';

/** Cadastrar cartão: o cartão se desenha enquanto se digita; os erros aparecem no campo. */
export function AddCardScreen() {
  const { colors, layout } = useTheme();
  const navigation = useNavigation();
  const purpose = useRoute<RouteProp<RootStackParamList, 'AddCard'>>().params?.purpose;
  const { showToast } = useAlerts();
  const [number, setNumber] = useState('');
  const [holder, setHolder] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [makeDefault, setMakeDefault] = useState(true);
  const [errors, setErrors] = useState<CardErrors>({});
  const [saving, setSaving] = useState(false);
  const brand = cardBrand(number);

  const save = async () => {
    const input = { number, holder, expiry, cvv };
    const found = validateCard(input);
    setErrors(found);
    if (Object.keys(found).length) {
      haptic.error();
      return;
    }
    setSaving(true);
    try {
      const card = await services.payments.addCard(input, { makeDefault });
      if (purpose === 'mensalidade') await services.membership.setBillingCard(card.id);
      haptic.success();
      showToast(`${cardTitle(card)} salvo`);
      navigation.goBack();
    } catch (e) {
      if (e instanceof CardValidationError) setErrors(e.fields);
      else showToast('Não deu para salvar o cartão. Tente de novo.');
      setSaving(false);
    }
  };

  const err = (k: keyof CardErrors) =>
    errors[k] ? (
      <Text variant="bodyS" tone="danger" style={{ marginTop: -4 }}>
        {errors[k]}
      </Text>
    ) : null;

  return (
    <Screen title="Novo cartão" scroll={false}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: layout.gutter, gap: 16, paddingBottom: 48 }}>
          <CardPreview brand={brand} number={number} holder={holder} expiry={expiry} />
          <View style={{ height: 8 }} />
          <AuthField
            label="Número do cartão"
            value={number}
            onChangeText={(t) => setNumber(formatCardNumber(t))}
            keyboardType="number-pad"
            placeholder="0000 0000 0000 0000"
            autoComplete="cc-number"
            textContentType="creditCardNumber"
          />
          {err('number')}
          <AuthField
            label="Nome no cartão"
            value={holder}
            onChangeText={setHolder}
            autoCapitalize="characters"
            placeholder="Como está impresso"
            autoComplete="cc-name"
          />
          {err('holder')}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1, gap: 8 }}>
              <AuthField
                label="Validade"
                value={expiry}
                onChangeText={(t) => setExpiry(formatExpiry(t))}
                keyboardType="number-pad"
                placeholder="MM/AA"
                autoComplete="cc-exp"
              />
              {err('expiry')}
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <AuthField
                label="Código de segurança"
                value={cvv}
                onChangeText={(t) => setCvv(t.replace(/\D/g, '').slice(0, cvvLength(brand)))}
                keyboardType="number-pad"
                placeholder={brand === 'amex' ? '0000' : '000'}
                password
                autoComplete="cc-csc"
              />
              {err('cvv')}
            </View>
          </View>
          <Pressable
            onPress={() => setMakeDefault((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: makeDefault }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                borderWidth: makeDefault ? 0 : 1.5,
                borderColor: colors.inkTertiary,
                backgroundColor: makeDefault ? colors.accent : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {makeDefault && <Ionicons name="checkmark" size={16} color={colors.inkOnRed} />}
            </View>
            <Text variant="bodyM">Usar como cartão padrão</Text>
          </Pressable>
          <Button label="Salvar cartão" onPress={save} loading={saving} fullWidth />
          <Text variant="bodyS" tone="tertiary">
            Demonstração: nada é cobrado. Teste com 4242 4242 4242 4242; o 4000 0000 0000 0002 simula um cartão recusado.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
