/**
 * Peças pequenas da tela do mapa de compra, com os tokens do app: casca da folha inferior,
 * quantidade, legenda das cadeiras, trilho de setores, etiqueta flutuante e linha do Espaço Fla+.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text, useTheme } from '@/design-system';
import { palette } from '@/design-system/tokens/colors';
import { SEAT_ACCESSIBLE, SEAT_TAKEN } from '@/services/seatmap/colors';
import { formatCurrency } from '@/utils/format';
import { haptic } from '@/utils/haptics';

/** Folha presa embaixo, sobre a cena. */
/**
 * Folha de baixo, sobre a cena. Com `onDismiss`, arrastar para baixo fecha (e quem hospeda volta um
 * nível); a alça no topo mostra que dá.
 */
export function Sheet({ children, onLayoutHeight, onDismiss }: { children: ReactNode; onLayoutHeight?: (h: number) => void; onDismiss?: () => void }) {
  const { colors, radius, layout } = useTheme();
  const [y] = useState(() => new Animated.Value(0));
  // quem fecha muda a cada render; o gesto lê sempre o atual (como em MapSheet)
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);
  // Os handlers só leem o ref durante o gesto, nunca no render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
      PanResponder.create({
        // só arrasto vertical para baixo: o trilho de setores e os botões continuam funcionando
        onMoveShouldSetPanResponder: (_, g) => !!dismissRef.current && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
        onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 70 || g.vy > 0.9) {
            haptic.select();
            Animated.timing(y, { toValue: 400, duration: 160, useNativeDriver: true }).start(() => {
              dismissRef.current?.();
              y.setValue(0);
            });
          } else Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
        },
        onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(),
      })
  );
  return (
    <Animated.View
      {...pan.panHandlers}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, transform: [{ translateY: y }] }}
    >
      <SafeAreaView
        edges={['bottom']}
        onLayout={(e) => onLayoutHeight?.(e.nativeEvent.layout.height)}
        style={{
          backgroundColor: colors.bgRaised,
          borderTopLeftRadius: radius.l,
          borderTopRightRadius: radius.l,
          borderTopWidth: 1,
          borderColor: colors.lineHairline,
        }}
      >
        {onDismiss ? (
          <View
            accessibilityRole="button"
            accessibilityLabel="Fechar e voltar"
            onAccessibilityTap={onDismiss}
            style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: 8, backgroundColor: colors.lineStrong, opacity: 0.35 }}
          />
        ) : null}
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: onDismiss ? 10 : 16, paddingBottom: 12, gap: 10 }}>{children}</View>
      </SafeAreaView>
    </Animated.View>
  );
}

/**
 * Nomes sobre a cena, nas posições que a cena manda (câmera parada): setores no estádio, blocos no
 * setor. Tinta escura fixa (a cena é clara nos dois temas), com halo claro para ler sobre o
 * vermelho e o cinza.
 */
export function SceneLabels({ items }: { items: { key: string; text: string; x: number; y: number; kind: 'sector' | 'block' }[] }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      {items.map((it) => (
        <Text
          key={it.key}
          variant={it.kind === 'block' ? 'displayS' : 'labelM'}
          numberOfLines={1}
          style={{
            position: 'absolute',
            left: it.x - 80,
            top: it.y - (it.kind === 'block' ? 14 : 9),
            width: 160,
            textAlign: 'center',
            color: palette.ink950,
            textShadowColor: 'rgba(255,255,255,0.85)',
            textShadowRadius: 4,
            textShadowOffset: { width: 0, height: 0 },
          }}
        >
          {it.text}
        </Text>
      ))}
    </View>
  );
}

/** `bare`: só os botões e o número (para dividir a linha com um botão). */
export function QuantityStepper({ value, max = 4, onChange, bare }: { value: number; max?: number; onChange: (n: number) => void; bare?: boolean }) {
  const { colors, radius } = useTheme();
  const btn = (delta: number, icon: 'remove' | 'add', label: string) => {
    const disabled = value + delta < 1 || value + delta > max;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          haptic.select();
          onChange(value + delta);
        }}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: radius.m,
          backgroundColor: colors.bgRaised2,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name={icon} size={20} color={colors.inkPrimary} />
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} accessibilityLabel={`${value} ${value === 1 ? 'ingresso' : 'ingressos'}`}>
      {bare ? null : (
        <Text variant="titleS" style={{ flex: 1 }}>
          Ingressos
        </Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: bare ? 10 : 16 }}>
        {btn(-1, 'remove', 'Menos um ingresso')}
        <Text variant="displayS" style={{ minWidth: 18, textAlign: 'center' }}>
          {value}
        </Text>
        {btn(1, 'add', 'Mais um ingresso')}
      </View>
    </View>
  );
}

/**
 * Legenda do nível bloco: amostras das cadeiras, numa linha, sem moldura. "Livre" mostra as cores
 * reais do estádio (paleta da especificação).
 */
export function SeatLegend({ palette }: { palette: string[] }) {
  const { colors } = useTheme();
  const free = palette.slice(0, 2);
  const items: [string, ReactNode][] = [
    [
      'Livre',
      <View key="l" style={{ flexDirection: 'row', borderRadius: 3, overflow: 'hidden' }}>
        {free.map((c) => (
          <View key={c} style={{ width: 12 / free.length, height: 12, backgroundColor: c }} />
        ))}
      </View>,
    ],
    ['Ocupada', <View key="o" style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: SEAT_TAKEN }} />],
    ['Sua escolha', <View key="s" style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: colors.accent }} />],
    ['Cadeirante', <View key="c" style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: SEAT_ACCESSIBLE, borderWidth: 1, borderColor: colors.lineHairline }} />],
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
      {items.map(([label, sw]) => (
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {sw}
          <Text variant="bodyS" tone="secondary">
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export interface RailItem {
  id: string;
  name: string;
  price: number | null;
  /** 'Esgotado', 'Últimos lugares' ou null. */
  status: string | null;
  disabled: boolean;
}

/** Trilho de setores no nível estádio: nome grande, preço embaixo, sem caixas nem chips. */
export function SectorRail({ items, selected, onPick }: { items: RailItem[]; selected: string | null; onPick: (id: string) => void }) {
  const { colors, layout } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -layout.gutter }} contentContainerStyle={{ paddingHorizontal: layout.gutter }}>
      {items.map((it, i) => {
        const on = it.id === selected;
        return (
          <Pressable
            key={it.id}
            disabled={it.disabled}
            onPress={() => {
              haptic.select();
              onPick(it.id);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled: it.disabled }}
            accessibilityLabel={`${it.name}${it.price != null ? `, a partir de ${formatCurrency(it.price)}` : ''}${it.status ? `, ${it.status}` : ''}`}
            style={({ pressed }) => ({
              paddingVertical: 6,
              paddingRight: 18,
              marginRight: 18,
              borderRightWidth: i < items.length - 1 ? 1 : 0,
              borderColor: colors.lineHairline,
              opacity: it.disabled ? 0.4 : pressed ? 0.7 : 1,
              minHeight: 44,
            })}
          >
            <Text variant="titleM" style={{ color: on ? colors.accentText : colors.inkPrimary }}>
              {it.name}
            </Text>
            <Text variant="bodyS" tone="secondary">
              {it.status ?? (it.price != null ? `a partir de ${formatCurrency(it.price)}` : '')}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Etiqueta flutuante (toque longo, "Ocupada"), presa a um ponto da cena. */
export function SceneTag({ x, y, title, detail, width }: { x: number; y: number; title: string; detail?: string; width: number }) {
  const { colors, radius } = useTheme();
  const w = Math.min(260, width - 32);
  const left = Math.min(Math.max(16, x - w / 2), width - 16 - w);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      <View
        style={{
          position: 'absolute',
          left,
          top: Math.max(8, y - 74),
          maxWidth: w,
          paddingHorizontal: 14,
          paddingVertical: 10,
          backgroundColor: colors.bgRaised,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: colors.lineHairline,
        }}
      >
        <Text variant="titleM">{title}</Text>
        {detail ? (
          <Text variant="bodyS" tone="secondary">
            {detail}
          </Text>
        ) : null}
      </View>
      <View style={{ position: 'absolute', left: x - 5, top: y - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.bgRaised }} />
    </View>
  );
}

/** Linha do Espaço Fla+ (serviço extra somado ao ingresso). */
export function ExtraToggle({ on, price, onChange }: { on: boolean; price: number; onChange: (v: boolean) => void }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`Espaço Fla+, mais ${formatCurrency(price)} por ingresso`}
      onPress={() => {
        haptic.select();
        onChange(!on);
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 48,
        paddingHorizontal: 14,
        borderRadius: radius.m,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.lineHairline,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.accentText : colors.inkTertiary} />
      <View style={{ flex: 1 }}>
        <Text variant="titleS">Espaço Fla+</Text>
      </View>
      <Text variant="bodyS" tone="secondary">
        + {formatCurrency(price)} por ingresso
      </Text>
    </Pressable>
  );
}
