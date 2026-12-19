import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorState, IconButton, Screen, Skeleton, Text, useAlerts, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import type { RootScreenProps } from '@/navigation/types';
import { services } from '@/services';
import { useAppState } from '@/state/AppStateProvider';
import { haptic } from '@/utils/haptics';
import { PriceLine, ProductPhoto } from './StoreParts';

/** Produto: galeria, nome, preço e parcelas, tamanhos com estoque, descrição e adicionar. */
export function ProductScreen({ route }: RootScreenProps<'Product'>) {
  const navigation = useNavigation();
  const { colors, layout, radius } = useTheme();
  const { width } = useWindowDimensions();
  const { setCart, cartCount } = useAppState();
  const { showToast } = useAlerts();
  const q = useAsync(() => services.store.getProduct(route.params.productId), [route.params.productId]);
  const [size, setSize] = useState<string>();
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);

  const cart = (
    <IconButton icon="bag-handle-outline" variant="plain" accessibilityLabel="Carrinho" badgeCount={cartCount} onPress={() => navigation.navigate('Cart')} />
  );
  if (q.loading)
    return (
      <Screen title="Loja" headerRight={cart}>
        <Skeleton height={width} radius={0} />
      </Screen>
    );
  if (q.error || !q.data)
    return (
      <Screen title="Loja" scroll={false}>
        <ErrorState onRetry={q.reload} />
      </Screen>
    );
  const p = q.data;
  // tamanho único ("UN") não precisa de escolha
  const sizes = p.sizes.filter((s) => s.label !== 'UN');
  const needsSize = sizes.length > 0;
  const chosen = needsSize ? size : p.sizes[0]?.label;

  const add = async () => {
    setAdding(true);
    try {
      setCart(await services.store.addToCart(p.id, chosen));
      haptic.success();
      showToast(`${p.name}${needsSize ? `, ${chosen}` : ''} no carrinho`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não deu para adicionar.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <Screen title="Loja" headerRight={cart}>
        <View>
          <FlatList
            data={p.images}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(u) => u}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ index }) => <ProductPhoto product={p} index={index} size={width} style={{ width, borderRadius: 0 }} />}
          />
          {p.images.length > 1 && (
            <View
              style={{ position: 'absolute', right: 16, bottom: 16, paddingHorizontal: 10, height: 26, borderRadius: radius.s, backgroundColor: colors.scrim, justifyContent: 'center' }}
            >
              <Text variant="labelM" tone="onMedia">
                {page + 1} de {p.images.length}
              </Text>
            </View>
          )}
        </View>

        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 24, gap: 32 }}>
          <View style={{ gap: 12 }}>
            <View style={{ gap: 4 }}>
              <Text variant="bodyM" tone="secondary">
                {p.brand}
              </Text>
              <Text variant="displayM">{p.name}</Text>
            </View>
            <PriceLine product={p} size="l" />
          </View>

          {needsSize && (
            <View style={{ gap: 12 }}>
              <Text variant="titleS">Tamanho{size ? `: ${size}` : ''}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {sizes.map((s) => {
                  const sel = s.label === size;
                  return (
                    <Pressable
                      key={s.label}
                      disabled={!s.available}
                      onPress={() => {
                        haptic.select();
                        setSize(s.label);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: sel, disabled: !s.available }}
                      accessibilityLabel={`Tamanho ${s.label}${s.available ? '' : ', esgotado'}`}
                      style={{
                        minWidth: 56,
                        height: 48,
                        paddingHorizontal: 12,
                        borderRadius: radius.s,
                        borderWidth: sel ? 0 : 1,
                        borderColor: colors.lineHairline,
                        backgroundColor: sel ? colors.inkPrimary : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: s.available ? 1 : 0.4,
                      }}
                    >
                      <Text
                        variant="labelM"
                        style={{ color: sel ? colors.bgCanvas : colors.inkPrimary, textDecorationLine: s.available ? 'none' : 'line-through' }}
                      >
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {sizes.some((s) => !s.available) && (
                <Text variant="bodyS" tone="tertiary">
                  Riscados: esgotados na Loja Oficial.
                </Text>
              )}
            </View>
          )}

          {p.personalization && (
            <View style={{ gap: 4 }}>
              <Text variant="titleS">Com seu nome e número</Text>
              <Text variant="bodyM" tone="secondary">
                A personalização é feita no site oficial. Peça personalizada não tem troca.
              </Text>
              <Button
                label="Personalizar no site oficial"
                variant="link"
                icon="open-outline"
                onPress={() => Linking.openURL(p.url).catch(() => undefined)}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          )}

          {(p.description.length > 0 || p.details.length > 0) && (
            <View style={{ gap: 12 }}>
              <Text variant="sectionTitle" accessibilityRole="header">
                Sobre o produto
              </Text>
              {p.description.map((t) => (
                <Text key={t.slice(0, 40)} variant="bodyM" tone="secondary">
                  {t}
                </Text>
              ))}
              {p.details.length > 0 && (
                <View style={{ marginTop: 8 }}>
                  {p.details.map((d, i) => (
                    <View key={d} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.lineHairline }}>
                      <Text variant="bodyM">{d}</Text>
                    </View>
                  ))}
                </View>
              )}
              <Button
                label="Ver na Loja Oficial"
                variant="link"
                icon="open-outline"
                onPress={() => Linking.openURL(p.url).catch(() => undefined)}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          )}
        </View>
        <View style={{ height: 120 }} />
      </Screen>

      <SafeAreaView
        edges={['bottom']}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bgCanvas, borderTopWidth: 1, borderColor: colors.lineHairline }}
      >
        <View style={{ padding: layout.gutter }}>
          <Button
            label={needsSize && !size ? 'Escolha o tamanho' : 'Adicionar ao carrinho'}
            disabled={needsSize && !size}
            loading={adding}
            onPress={add}
            fullWidth
          />
        </View>
      </SafeAreaView>
    </View>
  );
}
