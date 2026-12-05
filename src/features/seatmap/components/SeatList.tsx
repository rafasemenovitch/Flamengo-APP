/**
 * "Escolher pela lista": o mesmo fluxo da cena 3D em listas nativas (setor, bloco, fila, cadeira),
 * com os mesmos dados, preços e regras. Leitor de tela não usa cena 3D: todo o fluxo é possível aqui.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ListItem, Text, useTheme } from '@/design-system';
import type { StadiumLayout } from '@/services/seatmap/layout';
import type { MatchSeatMap } from '@/services/seatmap/SeatMapService';
import { formatCurrency } from '@/utils/format';

import { QuantityStepper } from './parts';

type Step = { kind: 'setores' } | { kind: 'blocos'; sectorId: string } | { kind: 'filas'; blockId: string } | { kind: 'cadeiras'; blockId: string; row: string };

export function SeatList({
  visible,
  data,
  layout,
  quantity,
  onQuantity,
  onClose,
  onPickSeat,
  onPickSector,
}: {
  visible: boolean;
  data: MatchSeatMap;
  layout: StadiumLayout;
  quantity: number;
  onQuantity: (n: number) => void;
  onClose: () => void;
  /** Cadeira escolhida (setor com lugar marcado): o app completa o grupo para a quantidade. */
  onPickSeat: (seatId: string) => void;
  /** Setor livre: segue para a reserva da quantidade. */
  onPickSector: (sectorId: string) => void;
}) {
  const { colors, layout: L } = useTheme();
  const [step, setStep] = useState<Step>({ kind: 'setores' });
  const spec = data.spec;
  const sectors = useMemo(() => spec.sectors.filter((s) => s.kind !== 'camarote' && data.sectorStates[s.id] !== 1), [spec, data]);

  const back = () => {
    if (step.kind === 'setores') return onClose();
    if (step.kind === 'blocos') return setStep({ kind: 'setores' });
    const block = spec.blocks.find((b) => b.id === step.blockId)!;
    if (step.kind === 'filas') return setStep({ kind: 'blocos', sectorId: block.sectorId });
    setStep({ kind: 'filas', blockId: step.blockId });
  };
  const sectorName = (id: string) => {
    const s = spec.sectors.find((x) => x.id === id)!;
    const twins = spec.sectors.filter((x) => x.ticketName === s.ticketName).length;
    return twins > 1 ? `${s.ticketName} · nível ${s.level}` : s.ticketName;
  };

  let title = 'Escolha seu setor';
  let body: React.ReactNode = null;
  if (step.kind === 'setores') {
    body = sectors.map((s) => {
      const st = data.sectorStates[s.id];
      const free = data.availability.sectors[s.id]?.free ?? 0;
      return (
        <ListItem
          key={s.id}
          title={sectorName(s.id)}
          subtitle={
            st === 2
              ? 'Esgotado'
              : `${s.seatingRule === 'assentoMarcado' ? 'Lugar marcado' : 'Lugar livre no setor'} · ${free.toLocaleString('pt-BR')} livres · a partir de ${formatCurrency(data.prices[s.id]?.plan ?? 0)}`
          }
          chevron={st !== 2}
          onPress={
            st === 2
              ? undefined
              : () => (s.seatingRule === 'assentoMarcado' ? setStep({ kind: 'blocos', sectorId: s.id }) : onPickSector(s.id))
          }
        />
      );
    });
  } else if (step.kind === 'blocos') {
    title = sectorName(step.sectorId);
    const seen = new Set<string>();
    body = spec.blocks
      .filter((b) => b.sectorId === step.sectorId)
      .map((b) => {
        const st = data.availability.blocks[b.id]!;
        const free = st.reduce((n, x) => n + (x === 0 ? 1 : 0), 0);
        const key = b.label + (seen.has(b.label) ? '-2' : '');
        seen.add(b.label);
        return (
          <ListItem
            key={key}
            title={`Bloco ${b.label}`}
            subtitle={free ? `${free} livres` : 'Sem lugares livres'}
            chevron={!!free}
            onPress={free ? () => setStep({ kind: 'filas', blockId: b.id }) : undefined}
          />
        );
      });
  } else if (step.kind === 'filas') {
    const block = spec.blocks.find((b) => b.id === step.blockId)!;
    title = `Bloco ${block.label}`;
    const seats = layout.seats(block);
    const st = data.availability.blocks[block.id]!;
    const rows = new Map<string, number>();
    seats.forEach((s, i) => rows.set(s.row, (rows.get(s.row) ?? 0) + (st[i] === 0 ? 1 : 0)));
    body = [...rows].map(([row, free]) => (
      <ListItem
        key={row}
        title={`Fila ${row}`}
        subtitle={free ? `${free} livres` : 'Sem lugares livres'}
        chevron={!!free}
        onPress={free ? () => setStep({ kind: 'cadeiras', blockId: block.id, row }) : undefined}
      />
    ));
  } else {
    const block = spec.blocks.find((b) => b.id === step.blockId)!;
    title = `Bloco ${block.label} · Fila ${step.row}`;
    const st = data.availability.blocks[block.id]!;
    body = layout
      .seats(block)
      .map((s, i) => ({ s, free: st[i] === 0 }))
      .filter((x) => x.s.row === step.row && x.free)
      .map(({ s }) => (
        <ListItem
          key={s.id}
          title={`Cadeira ${s.number}`}
          subtitle={s.kind === 'cadeirante' ? 'Vaga para cadeirante' : s.kind === 'acompanhanteCadeirante' ? 'Acompanhante de cadeirante' : s.kind !== 'comum' ? 'Cadeira especial' : undefined}
          chevron
          onPress={() => onPickSeat(s.id)}
        />
      ));
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={back} presentationStyle="fullScreen">
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, minHeight: 52, borderBottomWidth: 1, borderColor: colors.lineHairline }}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Voltar" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={24} color={colors.inkPrimary} />
          </Pressable>
          <Text variant="titleM" accessibilityRole="header" style={{ flex: 1 }}>
            {title}
          </Text>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={{ paddingHorizontal: L.gutter, paddingVertical: 12 }}>
            <QuantityStepper value={quantity} onChange={onQuantity} />
          </View>
          <View style={{ borderTopWidth: 1, borderColor: colors.lineHairline }}>{body}</View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
