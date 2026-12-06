/**
 * Controles escondidos do mapa de compra (painel da demonstração, toque longo no topo da Home):
 * desligar o mapa 3D na compra (volta a compra antiga), forçar ocupação e setor esgotado, qualidade
 * e plano de sócio.
 */
import { Pressable, View } from 'react-native';

import { Text, useTheme, radius } from '@/design-system';
import { seatMapDemo, type SeatMapDemoState } from '@/services';
import { haptic } from '@/utils/haptics';

import { useSeatMapDemo } from './useSeatMapDemo';

function Row<K extends keyof SeatMapDemoState>({ title, field, options }: { title: string; field: K; options: [SeatMapDemoState[K], string][] }) {
  const { colors } = useTheme();
  const state = useSeatMapDemo();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="labelM" tone="secondary">
        {title}
      </Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {options.map(([value, label]) => {
          const on = state[field] === value;
          return (
            <Pressable
              key={String(label)}
              onPress={() => {
                haptic.select();
                seatMapDemo.set({ [field]: value } as Partial<SeatMapDemoState>);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                flex: 1,
                height: 40,
                borderRadius: radius.s,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? colors.inkPrimary : 'transparent',
                borderWidth: on ? 0 : 1,
                borderColor: colors.lineHairline,
              }}
            >
              <Text variant="labelM" style={{ color: on ? colors.bgCanvas : colors.inkSecondary }} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SeatMapDemoControls() {
  const { perf } = useSeatMapDemo();
  return (
    <View style={{ marginTop: 12, gap: 10 }}>
      <Text variant="titleL">Mapa de compra</Text>
      <Row title="Mapa 3D em Comprar ingresso" field="enabled" options={[[true, 'Ligado'], [false, 'Compra antiga']]} />
      <Row title="Ocupação" field="scenario" options={[['normal', 'Normal'], ['lotado', 'Lotado'], ['metade', 'Metade'], ['vazio', 'Vazio']]} />
      <Row title="Setor esgotado" field="soldOutSector" options={[[null, 'Nenhum'], ['oeste-inferior', 'Oeste Inf.'], ['norte-inferior', 'Norte']]} />
      <Row title="Qualidade" field="quality" options={[['auto', 'Automática'], ['alto', 'Alta'], ['baixo', 'Baixa']]} />
      {perf ? (
        <Text variant="bodyS" tone="secondary">
          Último movimento: {perf.fps} quadros por segundo · {perf.drawCalls} desenhos · {Math.round(perf.triangles / 1000)} mil triângulos
        </Text>
      ) : null}
      <Row
        title="Plano de sócio"
        field="planId"
        options={[[null, 'O do torcedor'], ['plan-maraca-1', 'Maraca 1'], ['plan-maraca-3', 'Maraca 3'], ['plan-sem-fronteiras', 'S. Fronteiras']]}
      />
    </View>
  );
}
