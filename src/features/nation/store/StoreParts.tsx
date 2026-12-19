import { Image, PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale, Text, useTheme } from '@/design-system';
import type { Product } from '@/types/commerce';
import { formatCurrency } from '@/utils/format';

/**
 * Foto do produto no tamanho da tela: o servidor de imagens da loja (VTEX) devolve a foto já
 * reduzida em `/ids/<id>-<largura>-<altura>/`.
 */
export function productImage(url: string, points: number) {
  const px = Math.min(1000, Math.round(PixelRatio.getPixelSizeForLayoutSize(points) / 50) * 50);
  return url.replace(/\/ids\/(\d+)\//, `/ids/$1-${px}-${px}/`);
}

/** Quadro branco da foto: as fotos da loja têm fundo branco, então o quadro é branco nos dois temas. */
export function ProductPhoto({ product, size, index = 0, style }: { product: Product; size: number; index?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, radius } = useTheme();
  const src = product.images[index] ?? product.images[0];
  return (
    <View style={[{ backgroundColor: colors.bgProduct, borderRadius: radius.l, overflow: 'hidden', aspectRatio: 1 }, style]}>
      {src ? (
        <Image
          source={{ uri: productImage(src, size) }}
          accessibilityIgnoresInvertColors
          resizeMode="contain"
          style={{ width: '100%', height: '100%' }}
        />
      ) : null}
    </View>
  );
}

/** Desconto em % sobre o preço anterior (inteiro). */
export function discountPct(p: Pick<Product, 'price' | 'listPrice'>) {
  return p.listPrice ? Math.round((1 - p.price / p.listPrice) * 100) : 0;
}

/** Preço, preço anterior riscado e parcelas, na escala do app. */
export function PriceLine({ product, size = 's' }: { product: Product; size?: 's' | 'l' }) {
  const off = discountPct(product);
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: size === 'l' ? 'wrap' : 'nowrap' }}>
        <Text variant={size === 'l' ? 'displayM' : 'numericTable'}>{formatCurrency(product.price)}</Text>
        {product.listPrice ? (
          <Text variant="bodyS" tone="tertiary" style={{ textDecorationLine: 'line-through' }}>
            {formatCurrency(product.listPrice)}
          </Text>
        ) : null}
        {off >= 5 && size === 'l' ? (
          <Text variant="labelM" tone="brand">
            −{off}%
          </Text>
        ) : null}
      </View>
      {product.installments && product.installments.count > 1 ? (
        <Text variant={size === 'l' ? 'bodyM' : 'bodyS'} tone="secondary" numberOfLines={1}>
          {size === 'l'
            ? `ou ${product.installments.count}x de ${formatCurrency(product.installments.value)} sem juros`
            : `${product.installments.count}x de ${formatCurrency(product.installments.value)}`}
        </Text>
      ) : null}
    </View>
  );
}

/** Produto na grade: foto, nome em duas linhas e preço. */
export function ProductTile({ product, width, onPress }: { product: Product; width: number; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityLabel={`${product.name}, ${formatCurrency(product.price)}`}
      style={{ width, gap: 10 }}
    >
      <ProductPhoto product={product} size={width} />
      <View style={{ gap: 6 }}>
        <Text variant="titleS" numberOfLines={2} style={{ minHeight: 44 }}>
          {product.name}
        </Text>
        <PriceLine product={product} />
      </View>
    </PressableScale>
  );
}
