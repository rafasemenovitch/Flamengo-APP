/**
 * Compra pela lista: o mesmo fluxo do mapa, sem depender dele (o mapa pode não abrir, o aparelho
 * pode estar sem internet, o leitor de tela não navega um mapa). Setor → bloco → cadeira, com os
 * mesmos dados, preços e regras.
 *
 * Os desenhos saem da especificação do estádio (os mesmos blocos e cadeiras do mapa):
 * - cada setor da lista traz o estádio em miniatura com o setor aceso (onde fica);
 * - no setor de lugar marcado, o desenho do setor visto da arquibancada, gramado em cima, com os
 *   blocos para tocar;
 * - no bloco, as cadeiras fileira a fileira, da frente (perto do gramado) para o fundo, na ordem
 *   em que estão de verdade.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Button, Text, useTheme } from '@/design-system';
import { fonts } from '@/design-system/tokens/typography';
import { AREA_MAP, SEAT_MAP } from '@/services/seatmap/colors';
import { saleAreasPlan } from '@/services/seatmap/geo';
import { spanAt, type StadiumLayout } from '@/services/seatmap/layout';
import { nearestGroup } from '@/services/seatmap/occupancy';
import type { MatchSeatMap } from '@/services/seatmap/SeatMapService';
import type { SeatPlace, Sector } from '@/services/seatmap/types';
import { formatCurrency } from '@/utils/format';
import { haptic } from '@/utils/haptics';

import { QuantityStepper } from './parts';

type Step = { kind: 'setores' } | { kind: 'setor'; sectorId: string } | { kind: 'bloco'; blockId: string };
type Plan = ReturnType<typeof saleAreasPlan>;
type UV = [number, number];

/** Lados, na ordem em que aparecem na lista (Oeste primeiro: é onde fica o lugar marcado). */
const SIDES: [string, string][] = [
  ['oeste', 'Oeste'],
  ['leste', 'Leste'],
  ['norte', 'Norte'],
  ['sul', 'Sul'],
];

const RAD = Math.PI / 180;

/** Caminho SVG de um polígono já em coordenadas de tela. */
const pathOf = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`;

export function SeatList({
  visible,
  data,
  layout,
  quantity,
  matchLine,
  onQuantity,
  onClose,
  onRefresh,
  refreshing,
  notice,
  onPickSeat,
  onPickSector,
  onPickBox,
}: {
  visible: boolean;
  data: MatchSeatMap;
  layout: StadiumLayout;
  quantity: number;
  /** "Flamengo × Palmeiras · hoje, 21h30". */
  matchLine: string;
  onQuantity: (n: number) => void;
  onClose: () => void;
  /** "Atualizar lugares": a ocupação de novo (outros podem ter comprado). */
  onRefresh: () => void;
  refreshing: boolean;
  /** Resultado da última atualização ("Lugares atualizados · 12 vendidos..."). */
  notice?: string | null;
  /** Cadeira escolhida (setor com lugar marcado): o app completa o grupo e abre o card. */
  onPickSeat: (seatId: string) => void;
  /** Setor livre: segue para a reserva da quantidade. */
  onPickSector: (sectorId: string) => void;
  /** Camarote escolhido: o app abre o card do camarote. */
  onPickBox: (boxId: string) => void;
}) {
  const { colors, layout: L, scheme } = useTheme();
  const [step, setStep] = useState<Step>({ kind: 'setores' });
  const spec = data.spec;
  const plan = useMemo(() => saleAreasPlan(spec, layout), [spec, layout]);
  const tone = scheme === 'dark' ? 'dark' : 'light';
  const sector = (id?: string) => spec.sectors.find((s) => s.id === id);
  const visitor = useMemo(() => new Set(data.visitorSectors), [data]);
  const sectorName = (s: Sector) =>
    s.kind === 'camarote'
      ? s.name.replace(/ \(.*\)$/, '').replace(/ e Tribuna/, '')
      : spec.sectors.filter((x) => x.ticketName === s.ticketName).length > 1
        ? `${s.ticketName} · nível ${s.level}`
        : s.ticketName;

  const back = () => {
    if (step.kind === 'setores') return onClose();
    if (step.kind === 'setor') return setStep({ kind: 'setores' });
    const b = spec.blocks.find((x) => x.id === step.blockId)!;
    setStep({ kind: 'setor', sectorId: b.sectorId });
  };

  let title = 'Escolha seu setor';
  let body: React.ReactNode = null;
  if (step.kind === 'setores') {
    body = (
      <SectorsStep
        data={data}
        plan={plan}
        tone={tone}
        visitor={visitor}
        name={sectorName}
        onPick={(s) => {
          haptic.select();
          setStep({ kind: 'setor', sectorId: s.id });
        }}
      />
    );
  } else if (step.kind === 'setor') {
    const s = sector(step.sectorId)!;
    title = sectorName(s);
    body =
      s.kind === 'camarote' ? (
        <BoxesStep data={data} sector={s} onPick={onPickBox} />
      ) : s.seatingRule === 'assentoMarcado' ? (
        <MarkedSectorStep data={data} layout={layout} plan={plan} tone={tone} sector={s} onPickBlock={(blockId) => setStep({ kind: 'bloco', blockId })} />
      ) : (
        <FreeSectorStep data={data} plan={plan} tone={tone} sector={s} quantity={quantity} onQuantity={onQuantity} onContinue={() => onPickSector(s.id)} />
      );
  } else {
    const b = spec.blocks.find((x) => x.id === step.blockId)!;
    title = `Bloco ${b.label}`;
    body = <BlockStep data={data} layout={layout} blockId={b.id} quantity={quantity} onQuantity={onQuantity} tone={tone} onPick={onPickSeat} />;
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={back} presentationStyle="fullScreen">
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: L.gutter, minHeight: 56, borderBottomWidth: 1, borderColor: colors.lineHairline }}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={step.kind === 'setores' ? 'Fechar a lista' : 'Voltar'} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={step.kind === 'setores' ? 'close' : 'chevron-back'} size={24} color={colors.inkPrimary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text variant="titleM" accessibilityRole="header" numberOfLines={1}>
              {title}
            </Text>
            <Text variant="bodyS" tone="secondary" numberOfLines={1}>
              {matchLine}
            </Text>
          </View>
          <Pressable
            onPress={onRefresh}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Atualizar lugares"
            accessibilityHint="Busca de novo quais lugares ainda estão livres"
            hitSlop={6}
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: refreshing ? 0.4 : 1 }}
          >
            <Ionicons name="refresh" size={21} color={colors.inkPrimary} />
          </Pressable>
        </View>
        {notice ? (
          <Text variant="bodyS" tone="secondary" accessibilityLiveRegion="polite" style={{ paddingHorizontal: L.gutter, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.lineHairline }}>
            {notice}
          </Text>
        ) : null}
        {body}
      </SafeAreaView>
    </Modal>
  );
}

// ─────────────────────────────────────────────── setores

function SectorsStep({
  data,
  plan,
  tone,
  visitor,
  name,
  onPick,
}: {
  data: MatchSeatMap;
  plan: Plan;
  tone: 'light' | 'dark';
  visitor: Set<string>;
  name: (s: Sector) => string;
  onPick: (s: Sector) => void;
}) {
  const { colors, layout: L } = useTheme();
  const listed = data.spec.sectors.filter((s) => s.kind !== 'cativa' && s.kind !== 'imprensa' && (data.sectorStates[s.id] !== 1 || visitor.has(s.id)));
  const groups: [string, Sector[]][] = [
    ...SIDES.map(([id, label]) => [label, listed.filter((s) => s.kind !== 'camarote' && sideOf(data, s) === id)] as [string, Sector[]]),
    ['Camarotes', listed.filter((s) => s.kind === 'camarote')],
  ];
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      {groups
        .filter(([, items]) => items.length)
        .map(([label, items]) => (
          <View key={label} style={{ paddingTop: 20 }}>
            <Text variant="labelM" tone="secondary" style={{ paddingHorizontal: L.gutter, paddingBottom: 6 }}>
              {label}
            </Text>
            {items.map((s) => {
              const st = data.sectorStates[s.id];
              const isVisitor = visitor.has(s.id);
              const free = data.availability.sectors[s.id]?.free ?? 0;
              const disabled = isVisitor || st === 2;
              const rule = s.kind === 'camarote' ? 'Camarote inteiro' : s.seatingRule === 'assentoMarcado' ? 'Lugar marcado' : 'Lugar livre no setor';
              const meta = isVisitor ? 'Torcida visitante' : st === 2 ? 'Esgotado' : `${rule} · ${free.toLocaleString('pt-BR')} livres`;
              const price = data.prices[s.id]?.plan ?? 0;
              return (
                <Pressable
                  key={s.id}
                  disabled={disabled}
                  onPress={() => onPick(s)}
                  accessibilityRole="button"
                  accessibilityState={{ disabled }}
                  accessibilityLabel={`${name(s)}. ${meta}${disabled ? '' : `. A partir de ${formatCurrency(price)}`}`}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    paddingHorizontal: L.gutter,
                    paddingVertical: 12,
                    borderTopWidth: 1,
                    borderColor: colors.lineHairline,
                    backgroundColor: pressed ? colors.bgRaised : 'transparent',
                    opacity: disabled ? 0.5 : 1,
                  })}
                >
                  <Locator plan={plan} sectorId={s.id} tone={tone} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text variant="titleS" numberOfLines={1}>
                      {name(s)}
                    </Text>
                    <Text variant="bodyS" tone="secondary" numberOfLines={1}>
                      {meta}
                    </Text>
                  </View>
                  {disabled ? null : (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="bodyS" tone="tertiary">
                        a partir de
                      </Text>
                      <Text variant="displayS">{formatCurrency(price)}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
    </ScrollView>
  );
}

/**
 * Lado do setor: o da maioria das cadeiras (um setor pode ter partes separadas, uma delas já no
 * canto de outro lado).
 */
function sideOf(data: MatchSeatMap, s: Sector) {
  // o nome de venda diz o lado ("Leste Inferior"); se não diz (Maracanã Mais), vale a maioria
  const named = data.spec.sides.find((x) => s.ticketName.toLowerCase().startsWith(x.name.toLowerCase()));
  if (named) return named.id;
  const votes = new Map<string, number>();
  for (const b of data.spec.blocks.filter((x) => x.sectorId === s.id)) {
    const mid = ((spanAt(b.span, 0.5) % 360) + 360) % 360;
    const side = data.spec.sides.find((x) => {
      const from = ((x.from % 360) + 360) % 360,
        to = ((x.to % 360) + 360) % 360;
      return from < to ? mid >= from && mid < to : mid >= from || mid < to;
    });
    if (side) votes.set(side.id, (votes.get(side.id) ?? 0) + b.seats);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/**
 * O estádio em miniatura, de cima (eixo maior na vertical), com o setor aceso no vermelho do app:
 * mostra onde ele fica sem precisar do mapa.
 */
function Locator({ plan, sectorId, tone, size }: { plan: Plan; sectorId: string; tone: 'light' | 'dark'; size: number }) {
  const c = AREA_MAP[tone];
  const { colors } = useTheme();
  const shapes = plan.filter((f) => f.kind === 'sector' || f.kind === 'box');
  let max = 1;
  for (const f of shapes) for (const [u, v] of f.points) max = Math.max(max, Math.abs(u), Math.abs(v));
  const k = (size / 2 - 1) / max;
  const xy = ([u, v]: UV): [number, number] => [size / 2 + v * k, size / 2 - u * k];
  return (
    <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={size / 2 - 34 * k} y={size / 2 - 52.5 * k} width={68 * k} height={105 * k} rx={2} fill={c.pitch} opacity={0.85} />
      {shapes.map((f, i) => {
        const on = f.properties.sector === sectorId;
        return <Path key={i} d={pathOf(f.points.map(xy))} fill={on ? colors.accent : c.off} stroke={on ? c.line : 'none'} strokeWidth={on ? 0.6 : 0} />;
      })}
    </Svg>
  );
}

// ─────────────────────────────────────────────── setor com lugar marcado

/**
 * Transformação "vista da arquibancada": o setor embaixo, o gramado em cima, esquerda e direita
 * como as de quem está sentado ali.
 */
function facingFrame(phiDeg: number) {
  // encaixa no lado (múltiplo de 90°): o gramado fica reto em cima mesmo num setor que não é
  // simétrico ao meio-campo
  const snapped = Math.round(phiDeg / 90) * 90;
  const c = Math.cos(snapped * RAD),
    s = Math.sin(snapped * RAD);
  return ([u, v]: UV): [number, number] => [-(-u * s + v * c), u * c + v * s];
}

function MarkedSectorStep({
  data,
  layout,
  plan,
  tone,
  sector,
  onPickBlock,
}: {
  data: MatchSeatMap;
  layout: StadiumLayout;
  plan: Plan;
  tone: 'light' | 'dark';
  sector: Sector;
  onPickBlock: (blockId: string) => void;
}) {
  const { colors, layout: L } = useTheme();
  const c = AREA_MAP[tone];
  const [width, setWidth] = useState(0);
  const blocks = data.spec.blocks.filter((b) => b.sectorId === sector.id);
  const free = (id: string) => {
    const st = data.availability.blocks[id];
    let n = 0;
    for (let i = 0; i < (st?.length ?? 0); i++) if (st![i] === 0) n++;
    return n;
  };
  // ângulo do meio do setor: média dos números dos blocos
  const labels = plan.filter((f) => f.kind === 'label' && f.properties.sector === sector.id);
  const mu = labels.reduce((a, f) => a + f.points[0]![0], 0) / Math.max(1, labels.length);
  const mv = labels.reduce((a, f) => a + f.points[0]![1], 0) / Math.max(1, labels.length);
  const frame = facingFrame(Math.atan2(mv, mu) / RAD);
  const shapes = plan.filter((f) => f.kind === 'block' && f.properties.sector === sector.id);
  // enquadramento: os blocos, mais uma faixa de gramado em cima
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const f of shapes)
    for (const p of f.points) {
      const [x, y] = frame(p);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const pitchBand = Math.max(10, (y1 - y0) * 0.45);
  // blocos de outros setores no mesmo enquadramento (Maracanã Mais no meio do Oeste, por exemplo):
  // em cinza, só para dar contexto
  const inView = (pts: UV[]) =>
    pts.some((p) => {
      const [x, y] = frame(p);
      return x > x0 - 2 && x < x1 + 2 && y > y0 - 2 && y < y1 + 2;
    });
  const others = plan.filter((f) => f.kind === 'block' && f.properties.sector !== sector.id && inView(f.points as UV[]));
  const W = Math.max(1, width),
    k = W / (x1 - x0 + 8);
  const H = (y1 - y0 + pitchBand + 6) * k;
  const toScreen = (p: UV): [number, number] => {
    const [x, y] = frame(p);
    return [(x - x0 + 4) * k, (y - y0 + pitchBand) * k];
  };
  const halfL = data.spec.pitch.length / 2,
    halfW = data.spec.pitch.width / 2;
  const pitch = pathOf(
    [
      [halfL, halfW],
      [halfL, -halfW],
      [-halfL, -halfW],
      [-halfL, halfW],
    ].map((p) => toScreen(p as UV))
  );

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={{ paddingHorizontal: L.gutter, paddingTop: 16, gap: 4 }}>
        <Text variant="bodyS" tone="secondary">
          Lugar marcado · {(data.availability.sectors[sector.id]?.free ?? 0).toLocaleString('pt-BR')} livres · Portão {sector.gates.join(' ou ')}
        </Text>
        <Text variant="bodyM">Toque no bloco para ver as cadeiras.</Text>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ marginHorizontal: L.gutter, marginTop: 16, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.bgRaised }}>
        {width ? (
          <Svg width={W} height={H} accessibilityLabel={`Desenho do setor ${sector.ticketName} com ${blocks.length} blocos, visto da arquibancada, gramado em cima`}>
            <Path d={pitch} fill={c.pitch} />
            {others.map((f) => (
              <Path key={`o-${String(f.properties.block)}`} d={pathOf(f.points.map(toScreen))} fill={c.off} stroke={c.line} strokeWidth={0.6} strokeOpacity={0.35} />
            ))}
            <SvgText x={W / 2} y={pitchBand * k * 0.45} fill="#FFFFFF" fontSize={13} fontFamily={fonts.semibold} textAnchor="middle">
              Gramado
            </SvgText>
            {shapes.map((f) => {
              const id = String(f.properties.block);
              const n = free(id);
              return (
                <Path
                  key={id}
                  d={pathOf(f.points.map(toScreen))}
                  fill={n ? c.fill : c.soldOut}
                  stroke={c.line}
                  strokeWidth={1.2}
                  onPress={n ? () => onPickBlock(id) : undefined}
                />
              );
            })}
            {labels.map((f) => {
              const [x, y] = toScreen(f.points[0] as UV);
              return (
                <G key={String(f.properties.block)}>
                  {/* só algarismos: a Anybody sem correção de maiúscula */}
                  <SvgText x={x} y={y + 5} fill={c.line} fontSize={15} fontFamily={fonts.displayNormal700} textAnchor="middle" onPress={() => onPickBlock(String(f.properties.block))}>
                    {String(f.properties.ref)}
                  </SvgText>
                </G>
              );
            })}
          </Svg>
        ) : (
          <View style={{ height: 160 }} />
        )}
      </View>
      <View style={{ marginTop: 20 }}>
        {blocks.map((b) => {
          const n = free(b.id);
          const rows = layout.tier(b.tierId).rows;
          return (
            <Pressable
              key={b.id}
              disabled={!n}
              onPress={() => onPickBlock(b.id)}
              accessibilityRole="button"
              accessibilityLabel={`Bloco ${b.label}. ${n ? `${n} livres` : 'Sem lugares livres'}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: L.gutter,
                paddingVertical: 12,
                borderTopWidth: 1,
                borderColor: colors.lineHairline,
                backgroundColor: pressed ? colors.bgRaised : 'transparent',
                opacity: n ? 1 : 0.5,
              })}
            >
              <Text variant="displayS" style={{ width: 64 }}>
                {b.label}
              </Text>
              <Text variant="bodyS" tone="secondary" style={{ flex: 1 }}>
                {n ? `${n} livres · ${rows} fileiras` : 'Sem lugares livres'}
              </Text>
              {n ? <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} /> : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

// ─────────────────────────────────────────────── bloco: as cadeiras

function BlockStep({
  data,
  layout,
  blockId,
  quantity,
  onQuantity,
  tone,
  onPick,
}: {
  data: MatchSeatMap;
  layout: StadiumLayout;
  blockId: string;
  quantity: number;
  onQuantity: (n: number) => void;
  tone: 'light' | 'dark';
  onPick: (seatId: string) => void;
}) {
  const { colors, layout: L } = useTheme();
  const seatC = SEAT_MAP[tone];
  const spec = data.spec;
  const block = spec.blocks.find((b) => b.id === blockId)!;
  const sector = spec.sectors.find((s) => s.id === block.sectorId)!;
  const [chosen, setChosen] = useState<SeatPlace[]>([]);
  // fileiras da frente (perto do gramado) para o fundo; cadeiras na ordem de quem está sentado ali
  const rows = useMemo(() => {
    const seats = layout.seats(block);
    const st = data.availability.blocks[block.id] ?? [];
    const byRow = new Map<number, { seat: SeatPlace; state: number }[]>();
    seats.forEach((seat, i) => byRow.set(seat.rowIndex, [...(byRow.get(seat.rowIndex) ?? []), { seat, state: st[i] ?? 1 }]));
    const mid = (Math.atan2(seats.reduce((a, x) => a + x.v, 0), seats.reduce((a, x) => a + x.u, 0)) / RAD + 360) % 360;
    const frame = facingFrame(mid);
    return [...byRow.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, list]) => list.sort((a, b) => frame([a.seat.u, a.seat.v])[0] - frame([b.seat.u, b.seat.v])[0]));
  }, [layout, block, data]);
  const free = rows.reduce((n, r) => n + r.filter((x) => x.state === 0).length, 0);
  // depois de "Atualizar lugares", uma cadeira escolhida pode ter sido vendida: a escolha some
  const freeIds = new Set(rows.flatMap((r) => r.filter((x) => x.state === 0).map((x) => x.seat.id)));
  const stillFree = chosen.every((x) => freeIds.has(x.id));
  const mine = new Set(stillFree ? chosen.map((x) => x.id) : []);
  const price = data.prices[sector.id]?.plan ?? 0;
  const pick = (seat: SeatPlace) => {
    haptic.select();
    const group = nearestGroup(layout, data.availability, spec, seat.id, quantity) ?? [seat];
    setChosen(group);
  };
  const CELL = 26;
  const [viewW, setViewW] = useState(0);
  const [gridW, setGridW] = useState(0);
  const widest = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const first = stillFree ? chosen[0] : undefined;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: L.gutter, paddingTop: 12, paddingBottom: 12, gap: 10, borderBottomWidth: 1, borderColor: colors.lineHairline }}>
        <Text variant="bodyS" tone="secondary">
          {sector.ticketName} · {free} livres · {rows.length} fileiras
        </Text>
        <QuantityStepper value={quantity} onChange={(n) => (onQuantity(n), setChosen([]))} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 }}>
          {(
            [
              ['Livre', seatC.free],
              ['Ocupada', seatC.taken],
              ['Sua escolha', colors.accent],
              ['Cadeirante', seatC.accessible],
            ] as const
          ).map(([label, color]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} />
              <Text variant="bodyS" tone="secondary">
                {label}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 12 }}>
        {/* fileira mais larga que a tela: avisa que dá para deslizar (sem isso, metade do bloco passa despercebida) */}
        {gridW > viewW + 4 ? (
          <Text variant="bodyS" tone="secondary" style={{ paddingHorizontal: L.gutter, paddingBottom: 8 }}>
            Deslize para o lado: até {widest} cadeiras por fileira
          </Text>
        ) : null}
        <ScrollView
          horizontal
          persistentScrollbar
          onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
          onContentSizeChange={(w) => setGridW(w)}
          contentContainerStyle={{ paddingHorizontal: L.gutter }}
        >
          <View>
            {/* gramado em cima: a fileira A é a mais perto dele */}
            <View style={{ height: 28, marginLeft: 36, marginBottom: 10, borderRadius: 6, backgroundColor: AREA_MAP[tone].pitch, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="labelM" style={{ color: '#FFFFFF' }}>
                Gramado
              </Text>
            </View>
            {rows.map((row) => (
              <View key={row[0]!.seat.row} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Text variant="labelM" tone="secondary" style={{ width: 36 }}>
                  {row[0]!.seat.row}
                </Text>
                {row.map(({ seat, state }) => {
                  const isMine = mine.has(seat.id);
                  const bg = isMine ? colors.accent : state !== 0 ? seatC.taken : seat.kind === 'cadeirante' ? seatC.accessible : seatC.free;
                  return (
                    <Pressable
                      key={seat.id}
                      disabled={state !== 0}
                      onPress={() => pick(seat)}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: state !== 0, selected: isMine }}
                      accessibilityLabel={`Fila ${seat.row}, cadeira ${seat.number}, ${state !== 0 ? 'ocupada' : seat.kind === 'cadeirante' ? 'vaga para cadeirante' : 'livre'}`}
                      hitSlop={2}
                      style={{
                        width: CELL - 4,
                        height: CELL - 4,
                        marginRight: 4,
                        borderRadius: 5,
                        backgroundColor: bg,
                        borderWidth: isMine ? 2 : 0,
                        borderColor: AREA_MAP[tone].line,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text variant="labelTab" style={{ color: isMine ? '#FFFFFF' : state !== 0 ? colors.inkTertiary : '#FFFFFF', fontSize: 9 }}>
                        {seat.number}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
      {first ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: L.gutter, paddingVertical: 12, borderTopWidth: 1, borderColor: colors.lineHairline, backgroundColor: colors.bgRaised }}>
          <View style={{ flex: 1 }}>
            <Text variant="titleS">
              Fila {first.row} · {chosen.length > 1 ? `Cadeiras ${chosen.map((x) => x.number).join(', ')}` : `Cadeira ${first.number}`}
            </Text>
            <Text variant="bodyS" tone="secondary">
              {formatCurrency(price * chosen.length)}
              {chosen.length < quantity ? ` · só ${chosen.length} juntas aqui` : ''}
            </Text>
          </View>
          <Button label="Continuar" onPress={() => onPick(first.id)} />
        </View>
      ) : null}
    </View>
  );
}

// ─────────────────────────────────────────────── setor livre e camarotes

function FreeSectorStep({
  data,
  plan,
  tone,
  sector,
  quantity,
  onQuantity,
  onContinue,
}: {
  data: MatchSeatMap;
  plan: Plan;
  tone: 'light' | 'dark';
  sector: Sector;
  quantity: number;
  onQuantity: (n: number) => void;
  onContinue: () => void;
}) {
  const { layout: L } = useTheme();
  const price = data.prices[sector.id]?.plan ?? 0;
  return (
    <ScrollView contentContainerStyle={{ padding: L.gutter, gap: 20 }}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <Locator plan={plan} sectorId={sector.id} tone={tone} size={96} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyS" tone="secondary">
            Lugar livre no setor · {(data.availability.sectors[sector.id]?.free ?? 0).toLocaleString('pt-BR')} livres
          </Text>
          <Text variant="bodyM">Você escolhe onde ficar ao chegar. Portão {sector.gates.join(' ou ')}.</Text>
          <Text variant="displayS" style={{ marginTop: 6 }}>
            {formatCurrency(price)}
          </Text>
        </View>
      </View>
      <QuantityStepper value={quantity} onChange={onQuantity} />
      <Button label="Continuar" onPress={onContinue} fullWidth />
    </ScrollView>
  );
}

function BoxesStep({ data, sector, onPick }: { data: MatchSeatMap; sector: Sector; onPick: (boxId: string) => void }) {
  const { colors, layout: L } = useTheme();
  const boxes = data.spec.boxes.filter((b) => b.sectorId === sector.id);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Text variant="bodyS" tone="secondary" style={{ paddingHorizontal: L.gutter, paddingVertical: 14 }}>
        Camarote inteiro, com vista do campo · Portão {sector.gates.join(' ou ')}
      </Text>
      {boxes.map((b) => {
        const sold = !!data.availability.boxesSold[b.id];
        return (
          <Pressable
            key={b.id}
            disabled={sold}
            onPress={() => onPick(b.id)}
            accessibilityRole="button"
            accessibilityLabel={`${b.label}. ${b.capacity} lugares. ${sold ? 'Esgotado' : formatCurrency(data.boxPrices[b.id] ?? 0)}`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: L.gutter,
              paddingVertical: 12,
              borderTopWidth: 1,
              borderColor: colors.lineHairline,
              backgroundColor: pressed ? colors.bgRaised : 'transparent',
              opacity: sold ? 0.5 : 1,
            })}
          >
            <Text variant="displayS" style={{ width: 64 }}>
              {b.label.replace(/\D+/g, '') || b.label}
            </Text>
            <Text variant="bodyS" tone="secondary" style={{ flex: 1 }}>
              {b.capacity} lugares · nível {b.level}
            </Text>
            <Text variant={sold ? 'bodyS' : 'titleS'} tone={sold ? 'tertiary' : 'primary'}>
              {sold ? 'Esgotado' : formatCurrency(data.boxPrices[b.id] ?? 0)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
