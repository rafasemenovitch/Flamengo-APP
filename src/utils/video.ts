import type { Video } from '@/types/content';

export const isShortVideo = (video: Video) => video.format === 'short';
export const isLongVideo = (video: Video) =>
  video.format === 'long' || (!video.youtubeId && video.format === undefined);
export const videoScreen = (video: Video): 'ShortVideo' | 'VideoDetail' =>
  isShortVideo(video) ? 'ShortVideo' : 'VideoDetail';

/** Limites da sequência, sem saltar do último para o primeiro ou misturar formatos. */
export function nextShortIndex(index: number, delta: number, length: number) {
  return Math.max(0, Math.min(Math.max(0, length - 1), index + delta));
}
