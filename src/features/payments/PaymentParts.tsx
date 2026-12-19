import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';

import { Button, IconButton, Skeleton, Text, useTheme } from '@/design-system';
import type { RootStackParamList } from '@/navigation/types';
import { services } from '@/services';
import { BRAND_LABEL, formatCardNumber, installmentOptions } from '@/services/payments/card';
import type { CardBrand, PaymentChoice, PaymentResult, SavedCard } from '@/types/payments';
import { formatCurrency } from '@/utils/format';
import { haptic } from '@/utils/haptics';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const BRAND_MARK: Record<CardBrand | 'pix', string> = {
  visa: 'VISA',
  mastercard: 'MC',
  elo: 'ELO',
  amex: 'AMEX',
  hipercard: 'HIPER',
  outra: '••••',
  pix: 'PIX',
};

/** Selo da bandeira: só o nome em letras, sem logotipo de terceiros. */
export function BrandTile({ brand }: { brand: CardBrand | 'pix' }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={{
        width: 48,
        height: 32,
        borderRadius: radius.s,
        backgroundColor: colors.bgRaised2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant="labelTab" style={{ letterSpacing: 0.8 }}>
        {BRAND_MARK[brand]}
      </Text>
    </View>
  );
}

export function cardTitle(c: Pick<SavedCard, 'brand' | 'last4'>) {
  return `${BRAND_LABEL[c.brand]} •••• ${c.last4}`;
}

export function cardValidity(c: Pick<SavedCard, 'expMonth' | 'expYear'>) {
  return `${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(2)}`;
}

/** O cartão sendo digitado, desenhado como cartão (número em grupos, nome, validade, bandeira). */
export function CardPreview({ brand, number, holder, expiry }: { brand: CardBrand; number: string; holder: string; expiry: string }) {
  const { colors, radius } = useTheme();
  const digits = number.replace(/\D/g, '');
  const shown = formatCardNumber(digits.padEnd(brand === 'amex' ? 15 : 16, '•'));
  return (
    <View
      accessible
      accessibilityLabel={`Cartão ${BRAND_LABEL[brand]}`}
      style={{ aspectRatio: 1.586, borderRadius: radius.l, backgroundColor: colors.bgRaised2, padding: 20, justifyContent: 'space-between' }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ width: 40, height: 30, borderRadius: 6, backgroundColor: colors.lineHairline }} />
        <Text variant="displayS">{BRAND_LABEL[brand] === 'Cartão' ? '' : BRAND_LABEL[brand]}</Text>
      </View>
      <Text variant="titleL" style={{ letterSpacing: 2, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>
        {shown}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="labelTab" tone="tertiary">
            Nome
          </Text>
          <Text variant="titleS" numberOfLines={1}>
            {holder.trim().toUpperCase() || 'COMO ESTÁ NO CARTÃO'}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <Text variant="labelTab" tone="tertiary">
            Validade
          </Text>
          <Text variant="titleS">{expiry || 'MM/AA'}</Text>
        </View>
      </View>
    </View>
  );
}

function Radio({ on }: { on: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: on ? 7 : 1.5,
        borderColor: on ? colors.accent : colors.inkTertiary,
      }}
    />
  );
}

function ChoiceRow({ on, onPress, brand, title, detail }: { on: boolean; onPress: () => void; brand: CardBrand | 'pix'; title: string; detail?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 60,
        paddingVertical: 10,
        backgroundColor: pressed ? colors.bgRaised : 'transparent',
      })}
    >
      <Radio on={on} />
      <BrandTile brand={brand} />
      <View style={{ flex: 1 }}>
        <Text variant="titleS">{title}</Text>
        {detail ? (
          <Text variant="bodyS" tone="secondary">
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * Como pagar: os cartões salvos, o Pix e, no cartão, as parcelas sem juros. Começa no cartão
 * padrão. Volta à tela depois de cadastrar um cartão e já o escolhe.
 */
export function PaymentPicker({
  amount,
  value,
  onChange,
  pix = true,
  maxInstallments = 4,
  minInstallment = 30,
}: {
  amount: number;
  value: PaymentChoice | null;
  onChange: (c: PaymentChoice) => void;
  pix?: boolean;
  maxInstallments?: number;
  minInstallment?: number;
}) {
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [known, setKnown] = useState<Set<string>>(new Set());

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void services.payments.getCards().then((list) => {
        if (!alive) return;
        setCards(list);
        // cartão novo (voltando do cadastro) já vem escolhido
        const fresh = known.size ? list.find((c) => !known.has(c.id)) : undefined;
        setKnown(new Set(list.map((c) => c.id)));
        const def = fresh ?? list.find((c) => c.isDefault) ?? list[0];
        if (fresh || (!value && def)) onChange(def ? { kind: 'card', cardId: def.id, installments: 1 } : { kind: 'pix' });
        else if (!value && !def && pix) onChange({ kind: 'pix' });
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const options = installmentOptions(amount, maxInstallments, minInstallment);
  const card = value?.kind === 'card' ? value : null;
  const inst = card ? (options.find((o) => o.count === card.installments) ?? options[0]!) : null;

  if (!cards) return <Skeleton height={130} />;
  return (
    <View>
      {cards.map((c) => (
        <ChoiceRow
          key={c.id}
          on={card?.cardId === c.id}
          onPress={() => onChange({ kind: 'card', cardId: c.id, installments: card?.installments ?? 1 })}
          brand={c.brand}
          title={cardTitle(c)}
          detail={c.isDefault ? 'Cartão padrão' : `Validade ${cardValidity(c)}`}
        />
      ))}
      {pix && (
        <ChoiceRow on={value?.kind === 'pix'} onPress={() => onChange({ kind: 'pix' })} brand="pix" title="Pix" detail="Aprovado na hora" />
      )}
      <Button
        label="Adicionar cartão"
        variant="link"
        icon="add"
        iconPosition="left"
        onPress={() => navigation.navigate('AddCard', {})}
        style={{ alignSelf: 'flex-start' }}
      />
      {card && inst && options.length > 1 && (
        <View
          style={{
            marginTop: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingTop: 16,
            borderTopWidth: 1,
            borderColor: colors.lineHairline,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text variant="bodyS" tone="secondary">
              Parcelas sem juros
            </Text>
            <Text variant="displayS">
              {inst.count}x de {formatCurrency(inst.value)}
            </Text>
          </View>
          <IconButton
            icon="remove"
            accessibilityLabel="Menos parcelas"
            style={{ opacity: inst.count <= 1 ? 0.35 : 1 }}
            onPress={() => inst.count > 1 && onChange({ ...card, installments: inst.count - 1 })}
          />
          <IconButton
            icon="add"
            accessibilityLabel="Mais parcelas"
            style={{ opacity: inst.count >= options.length ? 0.35 : 1 }}
            onPress={() => inst.count < options.length && onChange({ ...card, installments: inst.count + 1 })}
          />
        </View>
      )}
    </View>
  );
}

function useCountdown(iso: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((Date.parse(iso) - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/**
 * Pix pendente: o código copia e cola (sempre DEMONSTRATIVO, sem QR Code que pareça de verdade),
 * a validade correndo e "Já paguei", que confere se caiu.
 */
export function PixPanel({ result, onPaid }: { result: PaymentResult; onPaid: () => Promise<void> }) {
  const { colors, radius } = useTheme();
  const [checking, setChecking] = useState(false);
  const left = useCountdown(result.pix!.expiresAt);
  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text variant="bodyM" tone="secondary">
          Pague {formatCurrency(result.amount)} no app do seu banco com o código abaixo.
        </Text>
        <Text variant="bodyS" tone="tertiary">
          Vale por {left}
        </Text>
      </View>
      <View style={{ backgroundColor: colors.bgRaised, borderRadius: radius.m, padding: 16, gap: 12 }}>
        <Text variant="labelM" tone="secondary">
          Pix copia e cola
        </Text>
        <Text variant="numericTable" selectable style={{ letterSpacing: 1 }}>
          {result.pix!.code}
        </Text>
        <Button
          label="Compartilhar código"
          variant="secondary"
          size="sm"
          icon="share-outline"
          onPress={() => void Share.share({ message: result.pix!.code })}
        />
      </View>
      <Button
        label="Já paguei"
        loading={checking}
        fullWidth
        onPress={async () => {
          setChecking(true);
          try {
            await onPaid();
          } finally {
            setChecking(false);
          }
        }}
      />
    </View>
  );
}
