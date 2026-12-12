import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';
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
import { NewsRow } from '@/features/shared/ContentCards';
import { useAsync } from '@/hooks/useAsync';
import type { RootScreenProps } from '@/navigation/types';
import { services } from '@/services';
import { youtubeUrl } from '@/services/flatv/catalog';
import type { Video } from '@/types/content';
import { formatCompact, formatDuration, formatRelative } from '@/utils/format';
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

export function VideoDetailScreen({ route }: RootScreenProps<'VideoDetail'>) {
  const navigation = useNavigation();
  const { layout } = useTheme();
  const q = useAsync(() => services.flatv.getVideo(route.params.videoId), [route.params.videoId]);
  const more = useAsync(() => services.flatv.getVideos());
  if (q.loading)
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
          ?.filter((x) => x.id !== v.id)
          .slice(0, 4)
          .map((x) => (
            <NewsRow
              key={x.id}
              video
              title={x.title}
              imageKey={x.imageKey}
              imageUri={x.thumbnailUrl}
              meta={x.durationSec > 0 ? formatDuration(x.durationSec) : 'FlaTV'}
              onPress={() =>
                navigation.navigate({
                  name: 'VideoDetail',
                  params: { videoId: x.id },
                  key: `video-${x.id}`,
                } as never)
              }
            />
          ))}
      </View>
    </Screen>
  );
}
