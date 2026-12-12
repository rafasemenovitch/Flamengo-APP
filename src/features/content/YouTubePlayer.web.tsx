import { useEffect, useMemo, useRef } from 'react';

import { youtubePlayerHtml, type YouTubePlayerProps } from './youtubeEmbed';

export function YouTubePlayer({ videoId, onError }: YouTubePlayerProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => youtubePlayerHtml(videoId, window.location.origin), [videoId]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.source === ref.current?.contentWindow &&
        event.data?.source === 'flamengo-youtube' &&
        event.data.videoId === videoId &&
        event.data.error === true
      )
        onError();
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [videoId, onError]);
  return (
    <iframe
      ref={ref}
      title="Player oficial do YouTube"
      srcDoc={html}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      onError={onError}
      style={{ border: 0, width: '100%', height: '100%' }}
    />
  );
}
