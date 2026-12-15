import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, PanResponder, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  ErrorState,
  IconButton,
  Screen,
  Skeleton,
  Text,
  TreatedImage,
  useTheme,
} from '@/design-system';
import { palette } from '@/design-system/tokens/colors';
import { useAsync } from '@/hooks/useAsync';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import type { RootScreenProps } from '@/navigation/types';
import { services } from '@/services';
import { youtubeUrl } from '@/services/flatv/catalog';
import type { Video } from '@/types/content';
import { isShortVideo, nextShortIndex } from '@/utils/video';
import { YouTubePlayer } from './YouTubePlayer';

function ShortPage({
  video,
  active,
  width,
  height,
  previous,
  next,
}: {
  video: Video;
  active: boolean;
  width: number;
  height: number;
  previous?: () => void;
  next?: () => void;
}) {
  const { layout, spacing } = useTheme();
  const [failed, setFailed] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  // Área de título também permite o gesto, sem colocar nenhuma camada sobre o player oficial.
  const gesture = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          if (g.dx < -60) next?.();
          if (g.dx > 60) previous?.();
        },
      }),
    [next, previous]
  );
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
    <View
      style={{ width, height }}
      aria-hidden={!active}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      <View style={{ flex: 1, minHeight: 200 }}>
        {active && video.youtubeId && !failed && video.embeddable !== false ? (
          <YouTubePlayer videoId={video.youtubeId} onError={fail} />
        ) : (
          <TreatedImage
            imageKey={video.imageKey}
            uri={video.thumbnailUrl}
            aspect="video"
            style={{ flex: 1 }}
          />
        )}
      </View>
      {active && (
        <View
          style={{
            paddingHorizontal: layout.gutter,
            paddingTop: spacing.lg,
            paddingBottom: spacing.sm,
            gap: spacing.sm,
          }}
        >
          <View {...gesture.panHandlers}>
            <Text variant="titleS" tone="onMedia" numberOfLines={3} selectable={false}>
              {video.title}
            </Text>
          </View>
          {(failed || video.embeddable === false) && (
            <Text variant="bodyS" tone="onMedia">
              Não foi possível reproduzir aqui. Assista pelo YouTube.
            </Text>
          )}
          {linkError && (
            <Text variant="bodyS" tone="onMedia">
              Não foi possível abrir o YouTube. Tente novamente.
            </Text>
          )}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
            }}
          >
            {previous ? (
              <IconButton
                icon="chevron-back"
                variant="onMedia"
                accessibilityLabel="Vídeo anterior"
                onPress={previous}
              />
            ) : (
              <View style={{ width: layout.minTouch }} />
            )}
            <Button
              label="Abrir no YouTube"
              variant="onMedia"
              size="sm"
              icon="logo-youtube"
              onPress={openYouTube}
            />
            {next ? (
              <IconButton
                icon="chevron-forward"
                variant="onMedia"
                accessibilityLabel="Próximo vídeo"
                onPress={next}
              />
            ) : (
              <View style={{ width: layout.minTouch }} />
            )}
          </View>
          {failed && (
            <Button label="Tentar novamente" variant="onMedia" size="sm" onPress={() => setFailed(false)} />
          )}
        </View>
      )}
    </View>
  );
}

function ShortSequence({
  videos,
  initialId,
  onClose,
}: {
  videos: Video[];
  initialId: string;
  onClose: () => void;
}) {
  const { spacing, layout } = useTheme();
  const { width, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pageHeight = windowHeight - insets.top - insets.bottom - layout.minTouch - spacing.sm;
  const focused = useIsFocused();
  const reduceMotion = useReduceMotion();
  const first = Math.max(
    0,
    videos.findIndex((v) => v.id === initialId)
  );
  const [index, setIndex] = useState(first);
  const pager = useRef<FlatList<Video>>(null);
  const goTo = useCallback(
    (delta: number) => {
      const target = nextShortIndex(index, delta, videos.length);
      if (target === index) return;
      pager.current?.scrollToIndex({ index: target, animated: !reduceMotion });
    },
    [index, videos.length, reduceMotion]
  );
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: palette.ink950 }}>
      <StatusBar style="light" />
      <View
        style={{
          minHeight: layout.minTouch + spacing.sm,
          paddingHorizontal: spacing.sm,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <IconButton icon="chevron-back" variant="onMedia" accessibilityLabel="Voltar" onPress={onClose} />
        <Text variant="labelM" tone="onMedia">
          Novidades rápidas
        </Text>
        <Text
          variant="bodyS"
          tone="onMedia"
          style={{ paddingRight: spacing.md }}
          accessibilityLiveRegion="polite"
        >
          {index + 1} de {videos.length}
        </Text>
      </View>
      <FlatList
        ref={pager}
        key={width}
        data={videos}
        style={{ flex: 1 }}
        contentContainerStyle={{ height: pageHeight }}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={index}
        keyExtractor={(v) => v.id}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        extraData={`${index}-${focused}-${pageHeight}`}
        initialNumToRender={1}
        maxToRenderPerBatch={3}
        windowSize={3}
        onScroll={(event) => {
          const offset = event.nativeEvent.contentOffset.x / width;
          const target = Math.round(offset);
          if (Math.abs(target - offset) < 0.05) setIndex(nextShortIndex(target, 0, videos.length));
        }}
        scrollEventThrottle={32}
        accessibilityLabel="Vídeos curtos da FlaTV"
        accessibilityHint="Deslize para a esquerda para avançar ou para a direita para voltar. Também há botões abaixo do título."
        renderItem={({ item, index: i }) => (
          <ShortPage
            video={item}
            width={width}
            height={pageHeight}
            active={focused && i === index}
            previous={i > 0 ? () => goTo(-1) : undefined}
            next={i < videos.length - 1 ? () => goTo(1) : undefined}
          />
        )}
      />
    </SafeAreaView>
  );
}

export function ShortVideoScreen({ route, navigation }: RootScreenProps<'ShortVideo'>) {
  const q = useAsync(async () => {
    const [selected, all] = await Promise.all([
      services.flatv.getVideo(route.params.videoId),
      services.flatv.getVideos(),
    ]);
    if (!isShortVideo(selected)) throw new Error('NOT_A_SHORT');
    return all.filter(isShortVideo);
  }, [route.params.videoId]);
  if (q.loading)
    return (
      <Screen title="Novidades rápidas" scroll={false}>
        <Skeleton height={500} />
      </Screen>
    );
  if (q.error || !q.data?.length)
    return (
      <Screen title="Novidades rápidas" scroll={false}>
        <ErrorState message="Este vídeo pode estar indisponível. Tente novamente." onRetry={q.reload} />
      </Screen>
    );
  return (
    <ShortSequence
      key={route.params.videoId}
      videos={q.data}
      initialId={route.params.videoId}
      onClose={() => navigation.goBack()}
    />
  );
}
