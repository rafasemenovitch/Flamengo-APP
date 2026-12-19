import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Linking, View, useWindowDimensions } from 'react-native';

import { Button, ErrorState, IconButton, PressableScale, Screen, Skeleton, Tabs, Text, useTheme } from '@/design-system';
import { useAsync } from '@/hooks/useAsync';
import type { RootScreenProps } from '@/navigation/types';
import { services } from '@/services';
import { useAppState } from '@/state/AppStateProvider';
import type { ProductCategory } from '@/types/commerce';
import { formatDayMonth } from '@/utils/format';
import { PriceLine, ProductPhoto, ProductTile } from './StoreParts';

const SECTIONS: { key: ProductCategory; label: string }[] = [
  { key: 'mantos', label: 'Mantos' },
  { key: 'roupas', label: 'Roupas' },
  { key: 'infantil', label: 'Infantil' },
  { key: 'bones', label: 'Bonés' },
  { key: 'acessorios', label: 'Acessórios' },
];
const PAGE = 24;

/** Loja: o manto do ano em destaque, as seções e a grade com os produtos da Loja Oficial. */
export function StoreScreen({ route }: RootScreenProps<'Store'>) {
  const navigation = useNavigation();
  const { layout } = useTheme();
  const { width } = useWindowDimensions();
  const { cartCount } = useAppState();
  const [section, setSection] = useState<ProductCategory>(route.params?.category ?? 'mantos');
  const [shown, setShown] = useState(PAGE);
  const hero = useAsync(async () => {
    const [mantos, date] = await Promise.all([services.store.getProducts('mantos'), services.store.getCatalogDate()]);
    return { manto: mantos[0] ?? null, date };
  });
  const q = useAsync(() => services.store.getProducts(section), [section]);
  const tile = Math.floor((Math.min(width, 600) - layout.gutter * 2 - 16) / 2);

  return (
    <Screen
      title="Loja"
      headerRight={
        <IconButton icon="bag-handle-outline" variant="plain" accessibilityLabel="Carrinho" badgeCount={cartCount} onPress={() => navigation.navigate('Cart')} />
      }
      refreshing={q.refreshing}
      onRefresh={q.refresh}
    >
      <View style={{ paddingHorizontal: layout.gutter, paddingTop: 16 }}>
        <Text variant="bodyL" tone="secondary">
          Loja Oficial
        </Text>
        <Text variant="displayL">Vista o Manto</Text>
      </View>

      <View style={{ paddingHorizontal: layout.gutter, marginTop: 24 }}>
        {hero.loading ? (
          <Skeleton height={width - layout.gutter * 2} radius={16} />
        ) : hero.data?.manto ? (
          <PressableScale
            scaleTo={0.99}
            onPress={() => navigation.navigate('Product', { productId: hero.data!.manto!.id })}
            accessibilityLabel={hero.data.manto.name}
            style={{ gap: 16 }}
          >
            <ProductPhoto product={hero.data.manto} size={width} />
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text variant="displayM">{hero.data.manto.name}</Text>
                <PriceLine product={hero.data.manto} />
              </View>
            </View>
          </PressableScale>
        ) : null}
      </View>

      <View style={{ marginTop: 40 }}>
        <Tabs
          segments={SECTIONS}
          value={section}
          onChange={(k) => {
            setSection(k);
            setShown(PAGE);
          }}
          accessibilityLabel="Seções da loja"
        />
      </View>

      <View style={{ paddingHorizontal: layout.gutter, marginTop: 24 }}>
        {q.loading ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} width={tile} height={tile + 90} radius={16} />
            ))}
          </View>
        ) : q.error || !q.data ? (
          <ErrorState compact onRetry={q.reload} />
        ) : (
          <>
            <Text variant="bodyS" tone="tertiary" style={{ marginBottom: 16 }}>
              {q.data.length} {q.data.length === 1 ? 'produto' : 'produtos'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 28 }}>
              {q.data.slice(0, shown).map((p) => (
                <ProductTile key={p.id} product={p} width={tile} onPress={() => navigation.navigate('Product', { productId: p.id })} />
              ))}
            </View>
            {q.data.length > shown && (
              <Button
                label={`Mostrar mais ${Math.min(PAGE, q.data.length - shown)}`}
                variant="secondary"
                fullWidth
                onPress={() => setShown((n) => n + PAGE)}
                style={{ marginTop: 28 }}
              />
            )}
          </>
        )}
      </View>

      {hero.data?.date && (
        <View style={{ paddingHorizontal: layout.gutter, marginTop: 40, gap: 4 }}>
          <Text variant="bodyS" tone="tertiary">
            Preços e estoque da Loja Oficial em {formatDayMonth(hero.data.date)}. Nesta versão, nada é cobrado nem enviado.
          </Text>
          <Button
            label="Loja Oficial no site"
            variant="link"
            icon="open-outline"
            onPress={() => Linking.openURL('https://www.flamengo.com.br/loja').catch(() => undefined)}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      )}
    </Screen>
  );
}
