import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  Button,
  ErrorState,
  Screen,
  SectionTitle,
  Skeleton,
  Text,
  TreatedImage,
  useTheme,
} from '@/design-system';
import { VideoCard } from '@/features/shared/ContentCards';
import { useAsync } from '@/hooks/useAsync';
import type { RootScreenProps } from '@/navigation/types';
import { services } from '@/services';
import { youtubeUrl } from '@/services/flatv/catalog';
import type { Video } from '@/types/content';
import { formatCompact, formatRelative } from '@/utils/format';
import { isLongVideo, isShortVideo } from '@/utils/video';
import { YouTubePlayer } from './YouTubePlayer';

function VideoPlayback({ video }: { video: Video }) {
  const { colors, layout } = useTheme();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const [failed, setFailed] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const showPlayer = video.youtubeId && video.embeddable !== false && !failed;
  async function openYouTube() {
    if (!video.youtubeId) return;
    try {
      await Linking.openURL(youtubeUrl(video.youtubeId));
      setLinkError(false);
    } catch {
      setLinkError(true);
    }
  }
  return (
    <>
      <View style={{ height: Math.max(200, (Math.min(width, layout.maxContentWidth) * 9) / 16) }}>
        {showPlayer && focused ? (
          <YouTubePlayer videoId={video.youtubeId!} onError={fail} />
        ) : (
          <TreatedImage imageKey={video.imageKey} uri={video.thumbnailUrl} aspect="video" style={{ flex: 1 }}>
            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="play" size={48} color={colors.inkOnRed} />
            </View>
          </TreatedImage>
        )}
      </View>
      {video.youtubeId ? (
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 16, gap: 8 }}>
          {(failed || video.embeddable === false) && (
            <Text variant="bodyS" tone="secondary">
              Não foi possível reproduzir aqui. Assista pelo YouTube.
            </Text>
          )}
          <Button label="Abrir no YouTube" variant="secondary" icon="logo-youtube" onPress={openYouTube} />
          {failed && (
            <Button label="Tentar no app novamente" variant="link" onPress={() => setFailed(false)} />
          )}
          {linkError && (
            <Text variant="bodyS" tone="secondary">
              Não foi possível abrir o YouTube. Tente novamente.
            </Text>
          )}
        </View>
      ) : (
        <View style={{ paddingHorizontal: layout.gutter, paddingTop: 16 }}>
          <Text variant="bodyS" tone="secondary">
            Vídeo demonstrativo. A reprodução não está disponível.
          </Text>
        </View>
      )}
    </>
  );
}

export function VideoDetailScreen({ route, navigation }: RootScreenProps<'VideoDetail'>) {
  const { layout } = useTheme();
  const { width } = useWindowDimensions();
  const q = useAsync(() => services.flatv.getVideo(route.params.videoId), [route.params.videoId]);
  const more = useAsync(() => services.flatv.getVideos());
  useEffect(() => {
    if (q.data && isShortVideo(q.data)) navigation.replace('ShortVideo', { videoId: q.data.id });
  }, [q.data, navigation]);
  if (q.loading || (q.data && isShortVideo(q.data)))
    return (
      <Screen title="FlaTV">
        <Skeleton height={220} radius={0} />
      </Screen>
    );
  if (q.error || !q.data)
    return (
      <Screen title="FlaTV" scroll={false}>
        <ErrorState message="Este vídeo pode estar indisponível. Tente novamente." onRetry={q.reload} />
      </Screen>
    );
  const v = q.data;
  return (
    <Screen title="FlaTV">
      <VideoPlayback key={v.id} video={v} />
      <View style={{ paddingHorizontal: layout.gutter, paddingTop: 24, gap: 12 }}>
        {v.membersOnly && (
          <Text variant="overline" tone="brand">
            Exclusivo sócio
          </Text>
        )}
        <Text variant="displayM">{v.title}</Text>
        <Text variant="bodyS" tone="tertiary">
          {v.views > 0 ? `${formatCompact(v.views)} visualizações · ` : ''}
          {formatRelative(v.publishedAt)}
        </Text>
        {v.matchId && (
          <Button
            label="Ver a partida"
            variant="link"
            onPress={() => navigation.navigate('MatchDetail', { matchId: v.matchId! })}
          />
        )}
      </View>
      <View style={{ marginTop: 32 }}>
        <SectionTitle title="A seguir" />
        {more.error && <ErrorState compact onRetry={more.reload} />}
        {more.data
          ?.filter((x) => x.id !== v.id && isLongVideo(x))
          .slice(0, 4)
          .map((x) => (
            <View key={x.id} style={{ paddingHorizontal: layout.gutter, marginBottom: 24 }}>
              <VideoCard
                key={x.id}
                video={x}
                width={Math.min(width, layout.maxContentWidth) - layout.gutter * 2}
                onPress={() =>
                  navigation.navigate({
                    name: 'VideoDetail',
                    params: { videoId: x.id },
                    key: `video-${x.id}`,
                  } as never)
                }
              />
            </View>
          ))}
      </View>
    </Screen>
  );
}
