import { useNavigation } from '@react-navigation/native';
import { useWindowDimensions, View } from 'react-native';

import { Button, EmptyState, ErrorState, SectionTitle, Skeleton, Text, useTheme } from '@/design-system';
import { HList, VideoCard, VideoTile } from '@/features/shared/ContentCards';
import type { AsyncState } from '@/hooks/useAsync';
import type { RecommendedItem, Video } from '@/types/content';
import { isLongVideo, isShortVideo } from '@/utils/video';

/** A FlaTV mantém os mesmos componentes, agora com duas coleções sem misturar formatos. */
export function FlaTVHome({
  videos,
  forYou,
}: {
  videos: AsyncState<Video[]>;
  forYou: AsyncState<RecommendedItem[]>;
}) {
  const navigation = useNavigation();
  const { layout, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width, layout.maxContentWidth) - layout.gutter * 2;
  const shorts = videos.data?.filter(isShortVideo).slice(0, 6);
  const longs = forYou.data
    ?.filter(
      (r): r is Extract<RecommendedItem, { kind: 'video' }> => r.kind === 'video' && isLongVideo(r.item)
    )
    .slice(0, 4);
  const moreShorts = () => navigation.navigate('FlaTV', { format: 'short' });
  const moreLongs = () => navigation.navigate('FlaTV', { format: 'long' });
  return (
    <View>
      <SectionTitle title="FlaTV" />
      <Text
        variant="titleM"
        style={{ paddingHorizontal: layout.gutter, marginBottom: spacing.lg }}
        accessibilityRole="header"
      >
        Novidades rápidas
      </Text>
      {videos.error ? (
        <ErrorState compact onRetry={videos.reload} />
      ) : shorts?.length === 0 ? (
        <EmptyState compact title="Nenhum vídeo curto por aqui ainda." />
      ) : (
        <HList
          data={shorts}
          loading={videos.loading}
          itemWidth={160}
          skeletonHeight={(160 * 16) / 9}
          keyOf={(v) => v.id}
          footer={
            <Button
              label="Ver mais"
              variant="secondary"
              onPress={moreShorts}
              accessibilityHint="Ver todos os vídeos curtos"
            />
          }
          renderItem={(v) => (
            <VideoTile
              video={v}
              width={160}
              onPress={() => navigation.navigate('ShortVideo', { videoId: v.id })}
            />
          )}
        />
      )}
      <View style={{ marginTop: spacing.xxxl }}>
        <Text
          variant="overline"
          tone="tertiary"
          style={{ paddingHorizontal: layout.gutter, marginBottom: spacing.sm }}
        >
          Para você
        </Text>
        <SectionTitle title="Novos vídeos" />
        {forYou.error ? (
          <ErrorState compact onRetry={forYou.reload} />
        ) : forYou.loading ? (
          <View style={{ paddingHorizontal: layout.gutter }}>
            <Skeleton height={(cardWidth * 9) / 16} />
          </View>
        ) : longs?.length === 0 ? (
          <EmptyState compact title="Nenhum vídeo longo por aqui ainda." />
        ) : (
          <View style={{ paddingHorizontal: layout.gutter, gap: spacing.xl }}>
            {longs?.map((r) => (
              <VideoCard
                key={r.item.id}
                video={r.item}
                width={cardWidth}
                reason={r.reason}
                onPress={() => navigation.navigate('VideoDetail', { videoId: r.item.id })}
              />
            ))}
            <Button
              label="Ver mais"
              variant="secondary"
              onPress={moreLongs}
              accessibilityHint="Ver todos os vídeos longos"
            />
          </View>
        )}
      </View>
    </View>
  );
}
