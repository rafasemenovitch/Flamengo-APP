import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { Pressable, View } from 'react-native';

import { Button, Monogram, Screen, SectionTitle, Skeleton, TabHeader, Text, useTheme } from '@/design-system';
import { closesIn } from '@/features/bolao/BolaoParts';
import { PollCard } from '@/features/shared/Engagement';
import { StreakCount } from '@/features/shared/Flame';
import { PriceLine, ProductPhoto } from './store/StoreParts';
import { DailyGames } from './DailyGames';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import { useAppState } from '@/state/AppStateProvider';
import { formatNumber } from '@/utils/format';

/**
 * Entrada do Bolão da Nação: o próximo jogo para palpitar e as posições nos
 * bolões. Tudo o mais (palpites, grupos, convites, regras) fica no Bolão.
 */
function BolaoEntry() {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const { colors, layout, radius } = useTheme();
  const q = useAsync(async () => {
    const [summary, matches, pools] = await Promise.all([
      services.bolao.getSummary(),
      services.bolao.getMatches(),
      services.bolao.getMyPools(),
    ]);
    return {
      summary,
      next: matches.open.find((m) => !m.locked),
      pools: pools.filter((p) => p.status === 'member'),
    };
  }, [isFocused]);

  if (!q.data)
    return (
      <View style={{ paddingHorizontal: layout.gutter }}>
        <Skeleton height={280} radius={radius.l} />
      </View>
    );
  const { summary, next, pools } = q.data;
  return (
    <View style={{ marginHorizontal: layout.gutter, borderRadius: radius.l, overflow: 'hidden' }}>
      <Pressable
        onPress={() => navigation.navigate('Bolao')}
        accessibilityRole="button"
        accessibilityLabel="Abrir o Bolão da Nação"
        style={({ pressed }) => ({
          backgroundColor: colors.bgRed,
          padding: 20,
          gap: 16,
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <Monogram
          color="white"
          width={150}
          opacity={0.1}
          style={{ position: 'absolute', right: -30, top: -20 }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <Text variant="displayM" tone="onPrimary">
            Bolão da Nação
          </Text>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="displayM" tone="onPrimary">
              {summary.totalPoints}
            </Text>
            <Text variant="bodyS" tone="onPrimary" style={{ opacity: 0.8 }}>
              pontos
            </Text>
          </View>
        </View>
        {next && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text variant="titleS" tone="onPrimary">
                {next.match.homeTeam.shortName} × {next.match.awayTeam.shortName}
              </Text>
              <Text variant="bodyS" tone="onPrimary" style={{ opacity: 0.8 }}>
                {next.guess
                  ? `Seu palpite: ${next.guess.home} × ${next.guess.away}`
                  : closesIn(next.match.kickoff)}
              </Text>
            </View>
            <Button
              label={next.guess ? 'Mudar' : 'Palpitar'}
              variant="light"
              size="sm"
              onPress={() => navigation.navigate('BolaoGuess', { matchId: next.match.id })}
            />
          </View>
        )}
      </Pressable>
      <View style={{ backgroundColor: colors.bgRaised }}>
        {pools.slice(0, 3).map((p, i) => {
          const pos = p.members.findIndex((m) => m.isYou) + 1;
          return (
            <Pressable
              key={p.id}
              onPress={() => navigation.navigate('BolaoPool', { poolId: p.id })}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingHorizontal: 20,
                minHeight: 56,
                borderTopWidth: i ? 1 : 0,
                borderColor: colors.lineHairline,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text variant="displayS" style={{ width: 44 }}>
                {pos}º
              </Text>
              <Text variant="titleS" numberOfLines={1} style={{ flex: 1 }}>
                {p.name}
              </Text>
              <Text variant="bodyS" tone="tertiary">
                {p.members.length} pessoas
              </Text>
            </Pressable>
          );
        })}
        <View
          style={{
            flexDirection: 'row',
            gap: 12,
            padding: 16,
            borderTopWidth: 1,
            borderColor: colors.lineHairline,
          }}
        >
          <Button
            label="Criar bolão"
            variant="secondary"
            size="sm"
            onPress={() => navigation.navigate('BolaoCreate')}
            style={{ flex: 1 }}
          />
          <Button
            label="Entrar com código"
            variant="secondary"
            size="sm"
            onPress={() => navigation.navigate('BolaoJoin')}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </View>
  );
}

/**
 * Convite para a loja, no desenho do "Jogue com a Nação" da Home, mais curto: o manto do ano com
 * o preço da Loja Oficial e a foto num quadro branco.
 */
function StoreInvite() {
  const navigation = useNavigation();
  const { colors, layout, radius } = useTheme();
  const q = useAsync(() => services.store.getProducts('mantos'));
  const manto = q.data?.[0];
  return (
    <Pressable
      onPress={() => navigation.navigate('Store')}
      accessibilityRole="button"
      accessibilityLabel={manto ? `Loja Oficial: ${manto.name}. Ir para a loja` : 'Ir para a loja'}
      style={({ pressed }) => ({
        marginHorizontal: layout.gutter,
        backgroundColor: colors.bgRaised,
        borderRadius: radius.l,
        padding: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        overflow: 'hidden',
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Monogram width={140} opacity={0.08} style={{ position: 'absolute', left: -30, bottom: -36 }} />
      <View style={{ flex: 1, gap: 10 }}>
        <Text variant="displayM">Loja Oficial</Text>
        {manto ? (
          <View style={{ gap: 2 }}>
            <Text variant="bodyS" tone="secondary" numberOfLines={1}>
              {manto.name.replace(/^Manto Flamengo /, 'Manto ')}
            </Text>
            <PriceLine product={manto} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="labelButton" tone="brand">
            Ir para a loja
          </Text>
          <Ionicons name="arrow-forward" size={18} color={colors.accentText} />
        </View>
      </View>
      {manto ? <ProductPhoto product={manto} size={104} style={{ width: 104 }} /> : null}
    </Pressable>
  );
}

/** Nação: a comunidade (pontos, pé quente, jogos do dia, bolões, enquetes) e o convite para a loja. */
export function NationScreen() {
  const navigation = useNavigation();
  const { colors, layout, radius } = useTheme();
  const { progress } = useAppState();
  const toNext = progress?.nextLevel
    ? (progress.points - progress.level.minPoints) / (progress.nextLevel.minPoints - progress.level.minPoints)
    : 1;

  return (
    <Screen reserveFab>
      <TabHeader
        title="Nação"
        right={
          <Button
            label="Ver ranking geral"
            variant="secondary"
            size="sm"
            onPress={() => navigation.navigate('Rankings')}
          />
        }
      />

      {/* Nível + pé quente: sem card, sem gradiente. */}
      <View style={{ paddingHorizontal: layout.gutter, marginTop: 48, gap: 12 }}>
        {!progress ? (
          <Skeleton height={160} radius={8} />
        ) : (
          <>
            {/* Temporada: nível, pontos e o próximo prêmio da trilha. */}
            <Pressable
              onPress={() => navigation.navigate('Trail')}
              accessibilityRole="button"
              accessibilityLabel={`Temporada: nível ${progress.level.name}, ${formatNumber(progress.points)} pontos. Abrir a trilha de prêmios`}
              style={({ pressed }) => ({ gap: 12, opacity: pressed ? 0.8 : 1 })}
            >
              <Text variant="bodyS" tone="secondary">
                Temporada {progress.season.year} · nível {progress.level.level}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <Text variant="displayL" tone="brand">
                  {progress.level.name}
                </Text>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="displayL">{formatNumber(progress.points)}</Text>
                  <Text variant="bodyS" tone="secondary">
                    pontos
                  </Text>
                </View>
              </View>
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: Math.round(toNext * 100) }}
                style={{
                  height: 4,
                  borderRadius: radius.full,
                  backgroundColor: colors.bgRaised2,
                  overflow: 'hidden',
                }}
              >
                <View style={{ width: `${toNext * 100}%`, height: '100%', backgroundColor: colors.accent }} />
              </View>
              <Text variant="bodyS" tone="secondary">
                {progress.nextLevel
                  ? `${formatNumber(progress.nextLevel.minPoints - progress.points)} pontos para ${progress.nextLevel.name}`
                  : 'Nível máximo da temporada'}
              </Text>
              {progress.nextReward && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    marginTop: 8,
                    padding: 16,
                    borderRadius: radius.l,
                    backgroundColor: colors.bgRaised,
                  }}
                >
                  <Ionicons
                    name={progress.nextReward.icon as keyof typeof Ionicons.glyphMap}
                    size={24}
                    color={colors.accentText}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyS" tone="secondary">
                      Próximo prêmio · faltam {formatNumber(progress.nextReward.points - progress.points)}
                    </Text>
                    <Text variant="titleS">{progress.nextReward.title}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.inkTertiary} />
                </View>
              )}
            </Pressable>

            {/* Pé quente: vitórias seguidas nos jogos em que você foi */}
            <View style={{ marginTop: 40, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <StreakCount value={progress.luckyStreak} />
              <View style={{ flex: 1, paddingBottom: 6 }}>
                <Text variant="titleM">Pé quente</Text>
                <Text variant="bodyM" tone="secondary">
                  {progress.luckyStreak === 1 ? 'vitória seguida' : 'vitórias seguidas'} com você no estádio
                </Text>
              </View>
            </View>
          </>
        )}
      </View>

      {/* Jogos do dia: entre a trilha e o bolão. */}
      <View style={{ marginTop: 48 }}>
        <DailyGames />
      </View>

      <View style={{ marginTop: 48 }}>
        <SectionTitle title="Bolão" action="Abrir" onAction={() => navigation.navigate('Bolao')} />
        <BolaoEntry />
      </View>

      <View style={{ marginTop: 48 }}>
        <SectionTitle title="Enquetes da torcida" />
        <View style={{ paddingHorizontal: layout.gutter }}>
          <PollCard />
        </View>
      </View>

      <View style={{ marginTop: 48 }}>
        <StoreInvite />
      </View>
    </Screen>
  );
}
