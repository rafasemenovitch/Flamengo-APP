import { useMemo } from 'react';
import { WebView } from 'react-native-webview';

import app from '../../../app.json';
import { youtubePlayerHtml, type YouTubePlayerProps } from './youtubeEmbed';

// Referer identifica o app conforme a documentação do player do YouTube em WebViews.
const BASE_URL = `https://${app.expo.android.package}/`;

export function YouTubePlayer({ videoId, onError }: YouTubePlayerProps) {
  const source = useMemo(
    () => ({ html: youtubePlayerHtml(videoId, BASE_URL), baseUrl: BASE_URL }),
    [videoId]
  );
  return (
    <WebView
      source={source}
      style={{ flex: 1 }}
      originWhitelist={['https://*', 'about:*']}
      javaScriptEnabled
      domStorageEnabled
      allowsFullscreenVideo
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction
      accessibilityLabel="Player oficial do YouTube"
      onError={onError}
      onHttpError={onError}
      onMessage={(event) => {
        try {
          const data = JSON.parse(event.nativeEvent.data);
          if (data.source === 'flamengo-youtube' && data.videoId === videoId && data.error === true)
            onError();
        } catch {
          /* ignora mensagens que não vieram do player */
        }
      }}
    />
  );
}
