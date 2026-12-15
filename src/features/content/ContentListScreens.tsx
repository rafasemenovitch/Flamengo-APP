import { useNavigation, useRoute } from '@react-navigation/native';
import { useMemo, useState } from 'react';
import { Linking, useWindowDimensions, View } from 'react-native';

import {
  Button,
  EmptyState,
  ErrorState,
  FilterBar,
  type FilterValues,
  Screen,
  Skeleton,
  Tabs,
  Text,
  useTheme,
} from '@/design-system';
import { CATEGORY_LABEL, NewsLead, NewsRow, VideoTile } from '@/features/shared/ContentCards';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import { FLATV_CHANNEL_URL } from '@/services/flatv/catalog';
import type { RootStackParamList } from '@/navigation/types';
import type { ContentCategory, VideoFormat } from '@/types/content';
import { videoScreen } from '@/utils/video';
import { filterContent, type ContentQuery, type Duration, type Period } from '@/utils/contentFilters';
import { formatDuration, formatRelative } from '@/utils/format';

type Hub = 'noticias' | 'flatv';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'tudo', label: 'Tudo' },
  { key: 'hoje', label: 'Hoje' },
  { key: '7d', label: 'Últimos 7 dias' },
  { key: '30d', label: 'Últimos 30 dias' },
];
const CATEGORIES: { key: 'todas' | ContentCategory; label: string }[] = [
  { key: 'todas', label: 'Todas' },
  ...(['jogos', 'elenco', 'bastidores', 'base', 'socio', 'feminino'] as ContentCategory[]).map((c) => ({
    key: c,
    label: CATEGORY_LABEL[c],
  })),
];
const SORTS = [
  { key: 'recentes', label: 'Mais recentes' },
  { key: 'antigos', label: 'Mais antigos' },
];
const DEFAULT_QUERY: ContentQuery = {
  period: 'tudo',
  category: 'todas',
  sort: 'recentes',
  duration: 'qualquer',
};
const DURATIONS: { key: Duration; label: string }[] = [
  { key: 'qualquer', label: 'Qualquer duração' },
  { key: 'curtos', label: 'Até 5 min' },
  { key: 'longos', label: 'Mais de 5 min' },
];

/**
 * Central de conteúdo (notícias + FlaTV) com filtros de período, categoria,
 * duração e ordem. Aberta pelo "Ver todas" de Notícias e de FlaTV.
 */
export function ContentHubScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const initialFormat = (route.params as RootStackParamList['FlaTV'])?.format ?? 'long';
  const { layout } = useTheme();
  const { width } = useWindowDimensions();
  const [hub, setHub] = useState<Hub>(route.name === 'FlaTV' ? 'flatv' : 'noticias');
  const [q, setQ] = useState<ContentQuery>(DEFAULT_QUERY);
  const [format, setFormat] = useState<Exclude<VideoFormat, 'unknown'>>(initialFormat);
  const [visibleVideos, setVisibleVideos] = useState(12);
  const [channelLinkError, setChannelLinkError] = useState(false);

  async function openChannel() {
    try {
      await Linking.openURL(FLATV_CHANNEL_URL);
      setChannelLinkError(false);
    } catch {
      setChannelLinkError(true);
    }
  }

  const news = useAsync(() => services.news.getLatest(100));
  const videos = useAsync(() => services.flatv.getVideos());
  const source = hub === 'noticias' ? news : videos;

  const newsItems = useMemo(
    () => filterContent(news.data ?? [], { ...q, duration: 'qualquer' }),
    [q, news.data]
  );
  const videoItems = useMemo(
    () =>
      filterContent(
        (videos.data ?? []).filter((v) => v.format === format),
        q
      ),
    [q, videos.data, format]
  );
  const count = hub === 'noticias' ? newsItems.length : videoItems.length;
  const tileWidth = Math.min(width, 600) - layout.gutter * 2;

  return (
    <Screen title="Mídia" refreshing={source.refreshing} onRefresh={source.refresh}>
      <Tabs<Hub>
        segments={[
          { key: 'noticias', label: 'Notícias' },
          { key: 'flatv', label: 'FlaTV' },
        ]}
        value={hub}
        onChange={setHub}
      />
      {hub === 'flatv' && (
        <View style={{ marginTop: 16 }}>
          <Tabs
            segments={[
              { key: 'short' as const, label: 'Novidades rápidas' },
              { key: 'long' as const, label: 'Novos vídeos' },
            ]}
            value={format}
            onChange={(value) => {
              setFormat(value);
              setVisibleVideos(12);
              setQ((prev) => ({ ...prev, duration: 'qualquer' }));
            }}
          />
        </View>
      )}
      {hub === 'flatv' && (
        <View style={{ paddingHorizontal: layout.gutter, marginTop: 16, gap: 8 }}>
          <Button
            label="Assista no YouTube"
            variant="secondary"
            icon="logo-youtube"
            onPress={openChannel}
            accessibilityHint="Abrir o canal oficial da Flamengo TV no YouTube"
          />
          {channelLinkError && (
            <Text variant="bodyS" tone="secondary">
              Não foi possível abrir o YouTube. Toque no botão para tentar novamente.
            </Text>
          )}
        </View>
      )}
      <View style={{ marginTop: 16 }}>
        <FilterBar
          groups={[
            { key: 'sort', title: 'Ordenar por', options: SORTS },
            { key: 'period', title: 'Período', options: PERIODS },
            { key: 'category', title: 'Categoria', options: CATEGORIES },
            ...(hub === 'flatv' ? [{ key: 'duration', title: 'Duração', options: DURATIONS }] : []),
          ]}
          value={q as unknown as FilterValues}
          defaults={DEFAULT_QUERY as unknown as FilterValues}
          onApply={(v) => {
            setQ(v as unknown as ContentQuery);
            setVisibleVideos(12);
          }}
          count={(v) => {
            const cq = v as unknown as ContentQuery;
            return hub === 'noticias'
              ? filterContent(news.data ?? [], { ...cq, duration: 'qualquer' }).length
              : filterContent(
                  (videos.data ?? []).filter((v) => v.format === format),
                  cq
                ).length;
          }}
          countLabel={(n) =>
            hub === 'noticias'
              ? `${n} ${n === 1 ? 'notícia' : 'notícias'}`
              : `${n} ${n === 1 ? 'vídeo' : 'vídeos'}`
          }
        />
      </View>

      <View style={{ marginTop: 8 }}>
        {source.loading ? (
          <View style={{ paddingHorizontal: layout.gutter, gap: 16 }}>
            <Skeleton height={220} radius={8} />
            <Skeleton height={72} radius={8} />
          </View>
        ) : source.error ? (
          <ErrorState compact onRetry={source.reload} />
        ) : count === 0 ? (
          <EmptyState compact title="Nada por aqui ainda." message="Tente outro período ou categoria." />
        ) : hub === 'noticias' ? (
          <View style={{ gap: 8 }}>
            {(() => {
              const [lead, ...rest] = newsItems;
              return (
                <>
                  {lead && (
                    <NewsLead
                      article={lead}
                      onPress={() => navigation.navigate('NewsDetail', { articleId: lead.id })}
                    />
                  )}
                  {rest.map((n) => (
                    <NewsRow
                      key={n.id}
                      title={n.title}
                      imageKey={n.imageKey}
                      meta={`${CATEGORY_LABEL[n.category]} · ${n.readMinutes} min · ${formatRelative(n.publishedAt)}`}
                      onPress={() => navigation.navigate('NewsDetail', { articleId: n.id })}
                    />
                  ))}
                </>
              );
            })()}
          </View>
        ) : (
          <View
            style={{
              paddingHorizontal: layout.gutter,
              gap: 32,
              flexDirection: format === 'short' ? 'row' : 'column',
              flexWrap: 'wrap',
            }}
          >
            {videoItems.slice(0, visibleVideos).map((v) => (
              <View
                key={v.id}
                style={{ gap: 4, width: format === 'short' ? (tileWidth - 32) / 2 : tileWidth }}
              >
                <VideoTile
                  video={v}
                  width={format === 'short' ? (tileWidth - 32) / 2 : tileWidth}
                  onPress={() => navigation.navigate(videoScreen(v), { videoId: v.id })}
                />
                <Text variant="bodyS" tone="tertiary">
                  {CATEGORY_LABEL[v.category]} ·{' '}
                  {v.durationSec > 0 ? `${formatDuration(v.durationSec)} · ` : ''}
                  {formatRelative(v.publishedAt)}
                </Text>
              </View>
            ))}
            {videoItems.length > visibleVideos && (
              <View style={{ width: tileWidth, gap: 12 }}>
                <Text variant="bodyS" tone="tertiary" align="center">
                  Mostrando {visibleVideos} de {videoItems.length} vídeos
                </Text>
                <Button
                  label="Carregar mais vídeos"
                  variant="secondary"
                  onPress={() => setVisibleVideos((current) => current + 12)}
                />
              </View>
            )}
          </View>
        )}
      </View>
    </Screen>
  );
}

/** Rotas antigas apontam para a central (abrindo na aba certa pelo nome da rota). */
export const NewsListScreen = ContentHubScreen;
export const FlaTVScreen = ContentHubScreen;
