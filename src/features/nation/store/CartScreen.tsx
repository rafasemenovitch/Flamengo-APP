import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, EmptyState, Screen, Text, useTheme } from '@/design-system';
import { ProductPhoto } from './StoreParts';
import { services } from '@/services';
import { useAppState } from '@/state/AppStateProvider';
import { formatCurrency } from '@/utils/format';

/** Carrinho: itens em linhas, resumo curto e o caminho para a finalização (entrega e pagamento). */
export function CartScreen() {
  const navigation = useNavigation();
  const { colors, layout, radius } = useTheme();
  const { cart, setCart } = useAppState();

  useEffect(() => {
    services.store.getCart().then(setCart);
  }, [setCart]);

  const update = async (productId: string, size: string | undefined, qty: number) =>
    setCart(await services.store.updateQuantity(productId, size, qty));

  if (cart && cart.items.length === 0) {
    return (
      <Screen title="Carrinho" scroll={false}>
        <EmptyState
          title="Seu carrinho está vazio."
          message="O manto novo está te esperando."
          actionLabel="Ir para a loja"
          onAction={() => navigation.navigate('Store')}
        />
      </Screen>
    );
  }

  const step = (icon: 'remove' | 'add' | 'trash-outline', label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 36,
        height: 36,
        borderRadius: radius.s,
        backgroundColor: colors.bgRaised2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      hitSlop={4}
    >
      <Ionicons name={icon} size={16} color={colors.inkPrimary} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <Screen title="Carrinho">
        <View style={{ borderTopWidth: 1, borderColor: colors.lineHairline }}>
          {cart?.items.map((i) => (
            <View
              key={`${i.productId}-${i.size}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 16,
                padding: layout.gutter,
                borderBottomWidth: 1,
                borderColor: colors.lineHairline,
              }}
            >
              <ProductPhoto product={i.product} size={72} style={{ width: 72, borderRadius: radius.s }} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="titleS" numberOfLines={2}>
                  {i.product.name}
                </Text>
                <Text variant="numericTable" tone="secondary">
                  {i.size && i.size !== 'UN' ? `${i.size} · ` : ''}
                  {formatCurrency(i.lineTotal)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {step(
                  i.quantity === 1 ? 'trash-outline' : 'remove',
                  i.quantity === 1 ? 'Remover item' : 'Diminuir',
                  () => update(i.productId, i.size, i.quantity - 1)
                )}
                <Text variant="displayS" style={{ minWidth: 18, textAlign: 'center' }}>
                  {i.quantity}
                </Text>
                {step('add', 'Aumentar', () => update(i.productId, i.size, i.quantity + 1))}
              </View>
            </View>
          ))}
        </View>

        {cart && (
          <View style={{ padding: layout.gutter, gap: 8 }}>
            {[
              ['Subtotal', formatCurrency(cart.subtotal)],
              ...(cart.memberDiscount > 0 ? [['Cupom de sócio (15%)', `− ${formatCurrency(cart.memberDiscount)}`]] : []),
              ['Frete', cart.shipping === 0 ? 'Grátis' : formatCurrency(cart.shipping)],
            ].map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="bodyM" tone="secondary">
                  {k}
                </Text>
                <Text variant="numericTable">{v}</Text>
              </View>
            ))}
          </View>
        )}
        <Text variant="bodyS" tone="tertiary" style={{ paddingHorizontal: layout.gutter }}>
          Preços da Loja Oficial. Cupom de sócio e frete são demonstrativos.
        </Text>
        <View style={{ height: 120 }} />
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
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: layout.gutter, gap: 16 }}>
          <Text variant="displayM" style={{ flex: 1 }}>
            {formatCurrency(cart?.total ?? 0)}
          </Text>
          <Button label="Finalizar" onPress={() => navigation.navigate('StoreCheckout')} disabled={!cart?.items.length} />
        </View>
      </SafeAreaView>
    </View>
  );
}
