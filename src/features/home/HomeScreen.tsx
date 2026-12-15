import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Animated, View } from 'react-native';

import { ErrorState, Monogram, Screen, SectionTitle, Skeleton, Text, useTheme } from '@/design-system';
import { NewsLead, NewsRow } from '@/features/shared/ContentCards';
import { PollCard } from '@/features/shared/Engagement';
import { StandingsTable } from '@/features/shared/MatchUI';
import { useAsync } from '@/hooks/useAsync';
import { useDemoScenario, useLiveMatch } from '@/hooks/useMatch';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { services } from '@/services';
import { useAppState } from '@/state/AppStateProvider';
import { useFootballVersion } from '@/state/football';
import { formatRelative } from '@/utils/format';
import { FlaTVHome } from './FlaTVHome';
import { HeroMatchCard } from './HeroMatchCard';
import { useWelcomePopup } from './useWelcomePopup';
import { DemoControlsSheet, HomeHeader, NationInvite, QuickActions } from './HomeParts';

function isToday(iso: string) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

/** Entrada das seções: fade + 12px, escalonada em 40ms, só na primeira carga. */
function Reveal({ index, children, style }: { index: number; children: ReactNode; style?: object }) {
  const reduceMotion = useReduceMotion();
  const { motion } = useTheme();
  const a = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.timing(a, {
      toValue: 1,
      duration: reduceMotion ? motion.duration.reduced : motion.duration.slow,
      delay: reduceMotion ? 0 : index * 40,
      easing: motion.easing.standard,
      useNativeDriver: true,
    }).start();
  }, [a, index, reduceMotion, motion]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: a,
          transform: [
            { translateY: reduceMotion ? 0 : a.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Início (especificação 13.1). */
export function HomeScreen() {
  const navigation = useNavigation();
  const { layout } = useTheme();
  const { profile } = useAppState();
  const footballVersion = useFootballVersion();
  const [scenario, setScenario] = useDemoScenario();
  const [demoPanel, setDemoPanel] = useState(false);

  const featured = useLiveMatch(() => services.matches.getFeaturedMatch(), [scenario], { alerts: true });
  const news = useAsync(() => services.news.getLatest(4));
  const videos = useAsync(() => services.flatv.getVideos());
  const standings = useAsync(
    () => services.matches.getStandings('brasileirao'),
    [featured.data?.status === 'finished']
  );
  const notifications = useAsync(() => services.profile.getNotifications());
  const forYou = useAsync(
    () =>
      services.recommendations.getForYou({
        favoritePlayerIds: profile?.favoritePlayerIds ?? [],
        interests: profile?.interests ?? [],
      }),
    [profile?.favoritePlayerIds.join(','), profile?.interests.join(','), footballVersion]
  );

  const match = featured.data;
  useWelcomePopup(match);
  const matchday = !!match && match.status === 'scheduled' && isToday(match.kickoff);

  const refreshNotifications = notifications.refresh;
  useFocusEffect(
    useCallback(() => {
      refreshNotifications();
    }, [refreshNotifications])
  );

  const onRefresh = useCallback(() => {
    featured.refresh();
    news.refresh();
    videos.refresh();
    standings.refresh();
    forYou.refresh();
    notifications.refresh();
  }, [featured, news, videos, standings, forYou, notifications]);

  const [lead, ...rest] = news.data ?? [];

  return (
    <Screen reserveFab refreshing={featured.refreshing || news.refreshing} onRefresh={onRefresh}>
      <DemoControlsSheet
        visible={demoPanel}
        value={scenario}
        onChange={setScenario}
        onClose={() => setDemoPanel(false)}
      />

      <HomeHeader matchday={matchday} onSecretLongPress={() => setDemoPanel(true)} />

      <View style={{ marginTop: 24 }}>
        {featured.error ? (
          <ErrorState compact onRetry={featured.reload} />
        ) : (
          <HeroMatchCard match={match} loading={featured.loading} />
        )}
      </View>

      <Reveal index={0} style={{ marginTop: 24 }}>
        <QuickActions matchday={matchday} />
      </Reveal>

      <Reveal index={1} style={{ marginTop: 32 }}>
        <NationInvite />
      </Reveal>

      {match?.status === 'finished' && match.manOfTheMatchPollId && (
        <Reveal index={1} style={{ marginTop: 48, paddingHorizontal: layout.gutter }}>
          <PollCard pollId={match.manOfTheMatchPollId} />
        </Reveal>
      )}

      <Reveal index={2} style={{ marginTop: 48 }}>
        <SectionTitle
          title="Brasileirão"
          action="Tabela"
          onAction={() => navigation.navigate('Standings', { competitionId: 'brasileirao' })}
        />
        {standings.loading || !standings.data ? (
          <View style={{ paddingHorizontal: layout.gutter }}>
            <Skeleton height={260} radius={8} />
          </View>
        ) : (
          <StandingsTable table={standings.data} compact />
        )}
      </Reveal>

      <Reveal index={3} style={{ marginTop: 48 }}>
        <SectionTitle title="Notícias" action="Ver todas" onAction={() => navigation.navigate('News')} />
        {news.error ? (
          <ErrorState compact onRetry={news.reload} />
        ) : news.loading || !lead ? (
          <View style={{ paddingHorizontal: layout.gutter, gap: 12 }}>
            <Skeleton height={220} radius={8} />
            <Skeleton height={72} radius={8} />
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <NewsLead
              article={lead}
              onPress={() => navigation.navigate('NewsDetail', { articleId: lead.id })}
            />
            <View style={{ marginTop: 8 }}>
              {rest.slice(0, 3).map((n) => (
                <NewsRow
                  key={n.id}
                  title={n.title}
                  imageKey={n.imageKey}
                  meta={`${n.readMinutes} min · ${formatRelative(n.publishedAt)}`}
                  onPress={() => navigation.navigate('NewsDetail', { articleId: n.id })}
                />
              ))}
            </View>
          </View>
        )}
      </Reveal>

      <Reveal index={4} style={{ marginTop: 48 }}>
        <FlaTVHome videos={videos} forYou={forYou} />
      </Reveal>

      {/* Assinatura discreta no fim do feed. */}
      <View style={{ alignItems: 'center', gap: 12, marginTop: 64 }}>
        <Monogram width={36} />
        <Text variant="bodyS" tone="tertiary">
          Uma vez Flamengo, sempre Flamengo.
        </Text>
      </View>
    </Screen>
  );
}
