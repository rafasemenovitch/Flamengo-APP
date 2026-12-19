/**
 * Cards do mapa de compra: ingresso da cadeira escolhida (com "Sua vista"), camarote, resumo com a
 * reserva de 10 minutos e a confirmação depois da compra simulada.
 */
import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import { Button, Text, useTheme } from '@/design-system';
import { palette } from '@/design-system/tokens/colors';

import type { ViewMark } from '../../../../seatmap/web/protocol';
import { formatCurrency } from '@/utils/format';

/** Código decorativo: barras a partir de um texto, que não formam código válido nenhum. */
function FakeCode({ seed }: { seed: string }) {
  const { colors } = useTheme();
  let h = 7;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bars: { w: number; gap: number }[] = [];
  for (let i = 0; i < 34; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    bars.push({ w: 1 + ((h >>> 16) % 3), gap: 1 + ((h >>> 8) % 2) });
  }
  return (
    <View accessible accessibilityLabel="Código demonstrativo, sem validade" style={{ gap: 3 }}>
      <View style={{ flexDirection: 'row', height: 26, overflow: 'hidden', opacity: 0.35 }}>
        {bars.map((b, i) => (
          <View key={i} style={{ width: b.w, marginRight: b.gap, backgroundColor: colors.inkPrimary }} />
        ))}
      </View>
      <Text variant="labelM" tone="secondary" style={{ fontSize: 10, letterSpacing: 1.2 }}>
        DEMONSTRATIVO
      </Text>
    </View>
  );
}

/** Foto do ponto de vista, com a marca de demonstração. */
/**
 * Túnel dos jogadores sobre uma vista: um ponto na boca do túnel e o nome logo acima. Ajuda a saber
 * de que lado do campo você está (o túnel fica no meio-campo do lado Oeste).
 */
export function TunnelTag({ x, y }: { x: number; y: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x - 90, top: y - 34, width: 180, alignItems: 'center' }}>
      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: palette.ink950 }}>
        <Text variant="labelM" style={{ color: palette.white }} numberOfLines={1}>
          Túnel dos jogadores
        </Text>
      </View>
      <View style={{ width: 1.5, height: 10, backgroundColor: palette.ink950 }} />
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: palette.white, borderWidth: 2, borderColor: palette.ink950 }} />
    </View>
  );
}

function ViewShot({ image, tag, onPress, marks = [] }: { image: string | null; tag: string; onPress?: () => void; marks?: ViewMark[] }) {
  const { colors, radius } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${tag}${marks.length ? ', com o túnel dos jogadores marcado' : ''}. Toque para ver em tela cheia e olhar em volta.`}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{ aspectRatio: 16 / 9, borderRadius: radius.m, overflow: 'hidden', backgroundColor: colors.bgRaised2 }}
    >
      {image ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
      {image && box.w ? marks.map((m) => <TunnelTag key={m.kind} x={m.x * box.w} y={m.y * box.h} />) : null}
      <View style={{ position: 'absolute', left: 10, top: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.scrim }}>
        <Text variant="labelM" style={{ color: colors.inkOnRed }}>
          {tag}
        </Text>
      </View>
      <Text variant="bodyS" style={{ position: 'absolute', right: 10, bottom: 6, color: colors.inkOnRed, opacity: 0.9 }}>
        vista aproximada · demonstração
      </Text>
    </Pressable>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text variant="bodyS" tone="secondary">
        {label}
      </Text>
      <Text variant="displayS">{value}</Text>
    </View>
  );
}

/** Ticket: corpo à esquerda, canhoto picotado à direita (preço e código). */
function Ticket({ children, planLabel, amount, seed }: { children: React.ReactNode; planLabel: string; amount: number; seed: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ flex: 1, paddingRight: 14, gap: 2 }}>{children}</View>
      <View style={{ width: 124, paddingLeft: 14, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, gap: 4 }}>
        <Text variant="bodyS" tone="secondary" numberOfLines={2}>
          {planLabel}
        </Text>
        {/* o preço cabe numa linha no canhoto (camarote inteiro passa de R$ 8 mil) */}
        <Text variant="displayS" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {amount >= 1000 && Number.isInteger(amount) ? formatCurrency(amount).replace(/,00$/, '') : formatCurrency(amount)}
        </Text>
        <FakeCode seed={seed} />
      </View>
    </View>
  );
}

export interface SeatCardData {
  sectorName: string;
  level: string;
  gates: string;
  block: string;
  row: string;
  seats: string;
  plural: boolean;
  amount: number;
  planLabel: string;
  seed: string;
  image: string | null;
  /** Marcas na foto (túnel dos jogadores). */
  marks?: ViewMark[];
  upgrade: { label: string; extra: number } | null;
  partial: boolean;
}

export function SeatTicketCard({
  data,
  onOpenView,
  onKeep,
  onOther,
  onUpgrade,
  busy,
}: {
  data: SeatCardData;
  onOpenView: () => void;
  onKeep: () => void;
  onOther: () => void;
  onUpgrade: () => void;
  busy: boolean;
}) {
  const { colors, radius } = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <ViewShot image={data.image} marks={data.marks} tag="Sua vista" onPress={onOpenView} />
      <Ticket planLabel={data.planLabel} amount={data.amount} seed={data.seed}>
        <Text variant="displayM">{data.sectorName}</Text>
        <Text variant="bodyS" tone="secondary">
          Nível {data.level} · {data.gates}
        </Text>
        <View style={{ flexDirection: 'row', gap: 18, marginTop: 8 }}>
          <Field label="Bloco" value={data.block} />
          <Field label="Fila" value={data.row} />
          <Field label={data.plural ? 'Cadeiras' : 'Cadeira'} value={data.seats} />
        </View>
      </Ticket>
      {data.partial ? (
        <Text variant="bodyS" tone="secondary">
          Não havia lugares juntos ao lado da cadeira tocada: estes são os mais próximos.
        </Text>
      ) : null}
      {data.upgrade ? (
        <Pressable
          onPress={onUpgrade}
          accessibilityRole="button"
          accessibilityLabel={`Upgrade para ${data.upgrade.label}, mais ${formatCurrency(data.upgrade.extra)}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 48,
            paddingHorizontal: 14,
            borderRadius: radius.m,
            borderWidth: 1,
            borderColor: colors.lineHairline,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text variant="bodyM">Upgrade para {data.upgrade.label}</Text>
          <Text variant="titleS" style={{ color: colors.accentText }}>
            + {formatCurrency(data.upgrade.extra)}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Ver outro lugar" variant="secondary" onPress={onOther} style={{ flex: 1 }} />
        <Button label="Ficar com este lugar" onPress={onKeep} loading={busy} style={{ flex: 1 }} />
      </View>
      <Text variant="bodyS" tone="secondary" style={{ textAlign: 'center' }}>
        Numeração demonstrativa
      </Text>
    </View>
  );
}

export function BoxCard({
  label,
  area,
  level,
  gates,
  capacity,
  sold,
  amount,
  image,
  marks,
  onView,
  onKeep,
  busy,
}: {
  label: string;
  area: string;
  level: string;
  gates: string;
  capacity: number;
  sold: boolean;
  amount: number;
  image: string | null;
  marks?: ViewMark[];
  onView: () => void;
  onKeep: () => void;
  busy: boolean;
}) {
  return (
    <View style={{ gap: 12 }}>
      <ViewShot image={image} marks={marks} tag="Vista do camarote" onPress={onView} />
      <Ticket planLabel="Camarote inteiro" amount={amount} seed={label}>
        <Text variant="displayM">{label}</Text>
        <Text variant="bodyS" tone="secondary">
          {area} · Nível {level} · {gates}
        </Text>
        <View style={{ flexDirection: 'row', gap: 18, marginTop: 8 }}>
          <Field label="Lugares" value={String(capacity)} />
          <Field label="Situação" value={sold ? 'Esgotado' : 'Livre'} />
        </View>
      </Ticket>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Ver a vista" variant="secondary" onPress={onView} style={{ flex: 1 }} />
        {sold ? null : <Button label="Escolher camarote" onPress={onKeep} loading={busy} style={{ flex: 1 }} />}
      </View>
      <Text variant="bodyS" tone="secondary" style={{ textAlign: 'center' }}>
        Preço demonstrativo
      </Text>
    </View>
  );
}

/** Minutos e segundos que faltam (atualiza a cada segundo); chama `onExpire` uma vez no fim. */
function useRemaining(expiresAt: string, onExpire: () => void) {
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(expiresAt) - Date.now()));
  useEffect(() => {
    let fired = false;
    const t = setInterval(() => {
      const ms = Math.max(0, Date.parse(expiresAt) - Date.now());
      setLeft(ms);
      if (ms === 0 && !fired) {
        fired = true;
        onExpire();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [expiresAt, onExpire]);
  const s = Math.ceil(left / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function HoldSummary({
  expiresAt,
  onExpire,
  match,
  lines,
  unitLabel,
  unit,
  quantity,
  extra,
  total,
  onConfirm,
  onCancel,
  busy,
  payment,
}: {
  /** Cartão que paga (null: falta cadastrar) e como trocar. */
  payment?: { label: string | null; onChange: () => void };
  expiresAt: string;
  onExpire: () => void;
  match: string;
  lines: string[];
  unitLabel: string;
  unit: number;
  quantity: number;
  extra: { price: number; on: boolean } | null;
  total: number;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const { colors } = useTheme();
  const left = useRemaining(expiresAt, onExpire);
  const row = (a: string, b: string, strong = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text variant={strong ? 'titleS' : 'bodyM'} tone={strong ? 'primary' : 'secondary'}>
        {a}
      </Text>
      <Text variant={strong ? 'displayS' : 'bodyM'}>{b}</Text>
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      <View accessibilityLiveRegion="polite" accessibilityLabel={`Seus lugares estão guardados por ${left}`}>
        <Text variant="bodyS" tone="secondary">
          Seus lugares estão guardados por
        </Text>
        <Text variant="displayL" style={{ color: colors.accentText }}>
          {left}
        </Text>
      </View>
      <View>
        <Text variant="titleM">{match}</Text>
        {lines.map((l) => (
          <Text key={l} variant="bodyS" tone="secondary">
            {l}
          </Text>
        ))}
      </View>
      <View style={{ borderTopWidth: 1, borderColor: colors.lineHairline }}>
        {row(`${quantity} × ${unitLabel}`, formatCurrency(unit * quantity))}
        {extra?.on ? row(`${quantity} × Espaço Fla+`, formatCurrency(extra.price * quantity)) : null}
        <View style={{ borderTopWidth: 1, borderColor: colors.lineHairline }}>{row('Total', formatCurrency(total), true)}</View>
      </View>
      {payment ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyS" tone="secondary">
              Pagamento
            </Text>
            <Text variant="titleS">{payment.label ?? 'Nenhum cartão cadastrado'}</Text>
          </View>
          <Button label={payment.label ? 'Trocar' : 'Cadastrar'} variant="link" onPress={payment.onChange} />
        </View>
      ) : null}
      <Text variant="bodyS" tone="secondary">
        Compra simulada: nada é cobrado e o ingresso não vale para entrar.
      </Text>
      <View style={{ gap: 10 }}>
        <Button label={payment?.label ? `Pagar ${formatCurrency(total)}` : 'Confirmar compra simulada'} onPress={onConfirm} loading={busy} fullWidth />
        <Button label="Cancelar" variant="secondary" onPress={onCancel} fullWidth />
      </View>
    </View>
  );
}

export function PurchaseDone({
  count,
  needsFace,
  onFace,
  onTickets,
}: {
  count: number;
  needsFace: boolean;
  onFace: () => void;
  onTickets: () => void;
}) {
  return (
    <View style={{ gap: 12 }}>
      <Text variant="displayM">{count > 1 ? 'Ingressos na carteira' : 'Ingresso na carteira'}</Text>
      <Text variant="bodyM" tone="secondary">
        {needsFace
          ? 'A entrada no estádio é pelo rosto. Faça o cadastro agora para não pegar fila no portão.'
          : 'A entrada no estádio é pelo rosto, e o seu cadastro está ativo.'}
      </Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Ver ingressos" variant="secondary" onPress={onTickets} style={{ flex: 1 }} />
        {needsFace ? <Button label="Cadastrar rosto agora" onPress={onFace} style={{ flex: 1.2 }} /> : null}
      </View>
    </View>
  );
}
